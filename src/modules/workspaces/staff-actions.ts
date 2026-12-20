"use server";

import * as z from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformRole } from "@/lib/platform";
import { audit } from "@/lib/security/audit";
import { hitRateLimit, rateLimitMessage } from "@/lib/security/rate-limit";
import { isMissingSchema } from "./active";

/**
 * Organização feita pela equipe da plataforma (/interno/usuarios): transferir pessoas entre
 * workspaces, mover ambientes, definir o tipo e arquivar. Só staff (private.platform_staff);
 * tudo fica na auditoria dos workspaces envolvidos.
 */
export type StaffState = { ok?: boolean; message?: string } | undefined;

const NOT_STAFF = { message: "Só a equipe da plataforma faz esta operação." };
const MIGRATION = { message: "Esta operação exige a migration 0025 aplicada no Supabase." };

async function requireStaff() {
  if ((await getPlatformRole()) === null) return null;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const rate = await hitRateLimit("membersWrite", data.user.id);
  if (!rate.allowed) return { limited: rateLimitMessage(rate.retryAfterSeconds) } as const;
  return { uid: data.user.id } as const;
}

function done(message: string): StaffState {
  revalidatePath("/interno/usuarios");
  revalidatePath("/clientes");
  return { ok: true, message };
}

/**
 * Transfere uma pessoa: "adicionar" coloca no destino e mantém onde está; "mover" também tira da
 * origem. Não deixa um workspace com outras pessoas sem owner.
 */
export async function transferMember(_s: StaffState, formData: FormData): Promise<StaffState> {
  const parsed = z
    .object({
      userId: z.uuid(),
      to: z.uuid({ error: "Escolha o workspace de destino." }),
      from: z.preprocess((v) => (v === "" ? undefined : v), z.uuid().optional()),
      role: z.enum(["owner", "admin", "member", "viewer"]),
      mode: z.enum(["mover", "adicionar"]),
    })
    .safeParse({
      userId: formData.get("userId"),
      to: formData.get("to"),
      from: formData.get("from") ?? undefined,
      role: formData.get("role"),
      mode: formData.get("mode"),
    });
  if (!parsed.success) return { message: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const who = await requireStaff();
  if (!who) return NOT_STAFF;
  if ("limited" in who) return { message: who.limited };
  const { userId, to, from, role, mode } = parsed.data;
  if (mode === "mover" && !from) return { message: "Escolha de qual workspace a pessoa sai." };
  if (mode === "mover" && from === to) return { message: "Origem e destino são o mesmo workspace." };

  const admin = createAdminClient();
  if (mode === "mover" && from) {
    const { data: current } = await admin.from("workspace_members").select("role").eq("workspace_id", from).eq("user_id", userId).maybeSingle();
    if (!current) return { message: "A pessoa não está no workspace de origem." };
    if (current.role === "owner") {
      const { data: rest } = await admin.from("workspace_members").select("role").eq("workspace_id", from).neq("user_id", userId);
      const others = rest ?? [];
      if (others.length > 0 && !others.some((m) => m.role === "owner")) {
        return { message: "A pessoa é a única owner da origem, que tem outros membros. Promova outro owner antes de mover." };
      }
    }
  }

  const { error } = await admin.from("workspace_members").upsert({ workspace_id: to, user_id: userId, role }, { onConflict: "workspace_id,user_id" });
  if (error) return { message: "Não foi possível colocar a pessoa no destino." };
  if (mode === "mover" && from) {
    const { error: delError } = await admin.from("workspace_members").delete().eq("workspace_id", from).eq("user_id", userId);
    if (delError) return { message: "A pessoa entrou no destino, mas não saiu da origem. Tente remover de novo." };
  }
  const detail = { member: userId, from: from ?? null, to, role, mode };
  await audit({ workspaceId: to, userId: who.uid, action: "member.transfer", detail });
  if (from && from !== to) await audit({ workspaceId: from, userId: who.uid, action: "member.transfer", detail });
  return done(mode === "mover" ? "Pessoa movida." : "Pessoa adicionada ao workspace.");
}

/** Move um ambiente com as coletas, os avisos e os tokens do widget (função move_environment, 0025). */
export async function moveEnvironment(_s: StaffState, formData: FormData): Promise<StaffState> {
  const parsed = z
    .object({ environmentId: z.uuid(), to: z.uuid({ error: "Escolha o workspace de destino." }) })
    .safeParse({ environmentId: formData.get("environmentId"), to: formData.get("to") });
  if (!parsed.success) return { message: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const who = await requireStaff();
  if (!who) return NOT_STAFF;
  if ("limited" in who) return { message: who.limited };
  const admin = createAdminClient();
  const { data: env } = await admin.from("fluig_environments").select("id, name, workspace_id").eq("id", parsed.data.environmentId).maybeSingle();
  if (!env) return { message: "Ambiente não encontrado." };
  if (env.workspace_id === parsed.data.to) return { message: "O ambiente já está nesse workspace." };
  const { error } = await admin.rpc("move_environment", { env: env.id, target: parsed.data.to });
  if (error) {
    if (isMissingSchema(error) || error.code === "PGRST202") return MIGRATION;
    if (/mesmo nome|nome no workspace/i.test(error.message)) return { message: "Já existe um ambiente com esse nome no destino. Renomeie antes de mover." };
    return { message: "Não foi possível mover o ambiente." };
  }
  const detail = { name: env.name, from: env.workspace_id, to: parsed.data.to };
  await audit({ workspaceId: env.workspace_id as string, userId: who.uid, environmentId: env.id as string, action: "environment.move", detail });
  await audit({ workspaceId: parsed.data.to, userId: who.uid, environmentId: env.id as string, action: "environment.move", detail });
  revalidatePath("/", "layout");
  return done(`Ambiente "${env.name}" movido.`);
}

/** Tipo (time, cliente, pessoal) e arquivamento do workspace. */
export async function updateWorkspaceKind(_s: StaffState, formData: FormData): Promise<StaffState> {
  const parsed = z
    .object({
      workspaceId: z.uuid(),
      kind: z.enum(["time", "cliente", "pessoal"]),
      name: z.string().trim().min(2, { error: "Nome muito curto." }).max(120),
      archived: z.enum(["sim", "nao"]),
    })
    .safeParse({ workspaceId: formData.get("workspaceId"), kind: formData.get("kind"), name: formData.get("name"), archived: formData.get("archived") });
  if (!parsed.success) return { message: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const who = await requireStaff();
  if (!who) return NOT_STAFF;
  if ("limited" in who) return { message: who.limited };
  const { workspaceId, kind, name, archived } = parsed.data;
  const admin = createAdminClient();
  const { data: before } = await admin.from("workspaces").select("archived_at").eq("id", workspaceId).maybeSingle();
  const { error } = await admin
    .from("workspaces")
    .update({ kind, name, archived_at: archived === "sim" ? ((before?.archived_at as string | null) ?? new Date().toISOString()) : null })
    .eq("id", workspaceId);
  if (error) {
    if (isMissingSchema(error)) return MIGRATION;
    return { message: error.code === "23505" ? "Já existe um workspace com esse nome." : "Não foi possível salvar." };
  }
  await audit({ workspaceId, userId: who.uid, action: "workspace.update", detail: { name, kind, archived: archived === "sim" } });
  revalidatePath("/", "layout");
  return done("Workspace atualizado.");
}
