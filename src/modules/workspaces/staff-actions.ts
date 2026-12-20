"use server";

import * as z from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformRole } from "@/lib/platform";
import { audit } from "@/lib/security/audit";
import { hitRateLimit, rateLimitMessage } from "@/lib/security/rate-limit";
import { getActiveWorkspace } from "@/lib/workspace";
import { isMissingSchema } from "./active";
import { LEFTOVER_TABLES, leftoverSummary } from "./staff-view";

/**
 * Organização feita pela equipe da plataforma na tela Workspaces (/clientes): transferir pessoas entre
 * workspaces, mover ambientes, definir o tipo e arquivar. Só staff (private.platform_staff);
 * tudo fica na auditoria dos workspaces envolvidos.
 */
export type StaffState = { ok?: boolean; message?: string } | undefined;

const NOT_STAFF = { message: "Só a equipe da plataforma faz esta operação." };
const MIGRATION = { message: "Esta operação exige a migration 0025 aplicada no Supabase." };
const MIGRATION_26 = { message: "Mover a pessoa com os dados dela exige a migration 0026 aplicada no Supabase. Nada foi alterado." };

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
  revalidatePath("/clientes");
  return { ok: true, message };
}

/** Quantidades devolvidas por transfer_member (migration 0026), em ordem de exibição. */
const MOVED_LABEL: [key: string, one: string, many: string][] = [
  ["ambientes", "ambiente", "ambientes"],
  ["conversas", "conversa", "conversas"],
  ["historico", "registro do histórico", "registros do histórico"],
  ["diagnosticos", "diagnóstico", "diagnósticos"],
  ["colecoes", "coleção", "coleções"],
  ["wsdls", "WSDL", "WSDLs"],
  ["avaliacoes", "avaliação", "avaliações"],
];

function movedParts(counts: Record<string, number>): string[] {
  return MOVED_LABEL.filter(([k]) => (counts[k] ?? 0) > 0).map(([k, one, many]) => `${counts[k]} ${counts[k] === 1 ? one : many}`);
}

function movedSummary(counts: Record<string, number>): string {
  const parts = movedParts(counts);
  return parts.length > 0 ? `Foram junto: ${parts.join(", ")}.` : "A pessoa não tinha dados nesse workspace.";
}

type Role = "owner" | "admin" | "member" | "viewer";
type TransferResult = { ok: true; counts: Record<string, number> } | { ok: false; message: string; stop?: boolean };

/**
 * Uma transferência. "adicionar" coloca no destino e mantém onde está (os dados ficam onde estão).
 * "mover" tira da origem e leva os dados numa transação só (transfer_member, migration 0026).
 * `stop`: erro que vale para todas (ex.: migration ausente), interrompe um lote.
 */
async function transferOne(
  actor: string,
  input: { userId: string; from?: string | undefined; to: string; role: Role; mode: "mover" | "adicionar"; withEnvironments: boolean },
): Promise<TransferResult> {
  const { userId, from, to, role, mode, withEnvironments } = input;
  const admin = createAdminClient();
  if (mode === "adicionar") {
    const { error } = await admin.from("workspace_members").upsert({ workspace_id: to, user_id: userId, role }, { onConflict: "workspace_id,user_id" });
    if (error) return { ok: false, message: "não foi possível colocar a pessoa no destino" };
    await audit({ workspaceId: to, userId: actor, action: "member.transfer", detail: { member: userId, from: null, to, role, mode } });
    return { ok: true, counts: {} };
  }
  // Mover: tudo ou nada no banco. Sem a migration 0026 não move, para não deixar dados para trás.
  const { data, error } = await admin.rpc("transfer_member", { p_user: userId, p_from: from, p_to: to, p_role: role, p_with_environments: withEnvironments });
  if (error) {
    if (isMissingSchema(error) || error.code === "PGRST202") return { ok: false, message: MIGRATION_26.message, stop: true };
    if (/única owner/i.test(error.message)) return { ok: false, message: "é a única owner da origem, que tem outros membros (promova outro owner antes)" };
    if (/mesmo nome/i.test(error.message)) return { ok: false, message: "o destino já tem um ambiente com o mesmo nome de um ambiente da pessoa (renomeie antes)" };
    if (/não está no workspace de origem/i.test(error.message)) return { ok: false, message: "não está no workspace de origem" };
    // Só a equipe chega aqui: mostrar o motivo do banco ajuda a resolver (não há segredo nele).
    console.error("[staff] transfer_member falhou", { code: error.code, message: error.message, details: error.details, hint: error.hint });
    return { ok: false, message: `${error.message}${error.code ? ` (${error.code})` : ""}` };
  }
  const counts = (data ?? {}) as Record<string, number>;
  const detail = { member: userId, from: from ?? null, to, role, mode, with_environments: withEnvironments, moved: counts };
  await audit({ workspaceId: to, userId: actor, action: "member.transfer", detail });
  if (from) await audit({ workspaceId: from, userId: actor, action: "member.transfer", detail });
  return { ok: true, counts };
}

/** Transfere uma pessoa (tela Pessoas ou ícone do membro). */
export async function transferMember(_s: StaffState, formData: FormData): Promise<StaffState> {
  const parsed = z
    .object({
      userId: z.uuid(),
      to: z.uuid({ error: "Escolha o workspace de destino." }),
      from: z.preprocess((v) => (v === "" ? undefined : v), z.uuid().optional()),
      role: z.enum(["owner", "admin", "member", "viewer"]),
      mode: z.enum(["mover", "adicionar"]),
      withEnvironments: z.boolean(),
    })
    .safeParse({
      userId: formData.get("userId"),
      to: formData.get("to"),
      from: formData.get("from") ?? undefined,
      role: formData.get("role"),
      mode: formData.get("mode"),
      withEnvironments: formData.get("withEnvironments") === "on",
    });
  if (!parsed.success) return { message: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const who = await requireStaff();
  if (!who) return NOT_STAFF;
  if ("limited" in who) return { message: who.limited };
  const input = parsed.data;
  if (input.mode === "mover" && !input.from) return { message: "Escolha de qual workspace a pessoa sai." };
  if (input.mode === "mover" && input.from === input.to) return { message: "Origem e destino são o mesmo workspace." };
  const result = await transferOne(who.uid, input);
  if (!result.ok) {
    return { message: result.stop ? result.message : `Não foi possível transferir a pessoa: ${result.message}. Nada foi alterado.` };
  }
  if (input.mode === "adicionar") return done("Pessoa adicionada ao workspace. Os dados dela continuam onde estavam.");
  revalidatePath("/", "layout");
  return done(`Pessoa movida. ${movedSummary(result.counts)}`);
}

/**
 * Transfere várias pessoas do mesmo workspace de uma vez (seleção na tela Workspaces). Cada pessoa
 * é uma transação própria: se uma falhar, as outras seguem, e a mensagem diz quem ficou e por quê.
 * Papel "manter" usa o papel atual de cada um na origem.
 */
export async function transferMembers(_s: StaffState, formData: FormData): Promise<StaffState> {
  const parsed = z
    .object({
      userIds: z.array(z.uuid()).min(1, { error: "Selecione pelo menos uma pessoa." }).max(50, { error: "Selecione no máximo 50 pessoas por vez." }),
      from: z.uuid(),
      to: z.uuid({ error: "Escolha o workspace de destino." }),
      role: z.enum(["manter", "owner", "admin", "member", "viewer"]),
      mode: z.enum(["mover", "adicionar"]),
      withEnvironments: z.boolean(),
    })
    .safeParse({
      userIds: [...new Set(formData.getAll("userId").map(String))],
      from: formData.get("from"),
      to: formData.get("to"),
      role: formData.get("role"),
      mode: formData.get("mode"),
      withEnvironments: formData.get("withEnvironments") === "on",
    });
  if (!parsed.success) return { message: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const who = await requireStaff();
  if (!who) return NOT_STAFF;
  if ("limited" in who) return { message: who.limited };
  const { userIds, from, to, role, mode, withEnvironments } = parsed.data;
  if (from === to) return { message: "Origem e destino são o mesmo workspace." };

  const admin = createAdminClient();
  const [{ data: rows }, { data: profiles }] = await Promise.all([
    admin.from("workspace_members").select("user_id, role").eq("workspace_id", from).in("user_id", userIds),
    admin.from("profiles").select("id, full_name, email").in("id", userIds),
  ]);
  const currentRole = new Map((rows ?? []).map((r) => [r.user_id as string, r.role as Role]));
  const label = new Map((profiles ?? []).map((p) => [p.id as string, ((p.full_name as string | null) ?? (p.email as string | null) ?? "pessoa") as string]));
  // Owners por último: assim a regra "não deixar a origem sem owner" considera quem ainda vai sair.
  const order = [...userIds].sort((x, y) => Number(currentRole.get(x) === "owner") - Number(currentRole.get(y) === "owner"));

  let moved = 0;
  const totals: Record<string, number> = {};
  const failures: string[] = [];
  for (const userId of order) {
    const own = currentRole.get(userId);
    if (!own) {
      failures.push(`${label.get(userId) ?? "pessoa"}: não está no workspace de origem`);
      continue;
    }
    const result = await transferOne(who.uid, { userId, from: mode === "mover" ? from : undefined, to, role: role === "manter" ? own : role, mode, withEnvironments });
    if (!result.ok) {
      if (result.stop) return moved > 0 ? { message: `${moved} transferida(s); as demais pararam: ${result.message}` } : { message: result.message };
      failures.push(`${label.get(userId) ?? "pessoa"}: ${result.message}`);
      continue;
    }
    moved += 1;
    for (const [k, v] of Object.entries(result.counts)) totals[k] = (totals[k] ?? 0) + (typeof v === "number" ? v : 0);
  }

  revalidatePath("/", "layout");
  revalidatePath("/clientes");
  const verb = mode === "mover" ? (moved === 1 ? "movida" : "movidas") : moved === 1 ? "adicionada" : "adicionadas";
  const head = moved > 0 ? `${moved} ${moved === 1 ? "pessoa" : "pessoas"} ${verb}.` : "Ninguém foi transferido.";
  const extra = mode === "mover" && moved > 0 && movedParts(totals).length > 0 ? ` Foram junto: ${movedParts(totals).join(", ")}.` : "";
  const fail = failures.length > 0 ? ` Não transferidas: ${failures.join("; ")}.` : "";
  return { ok: failures.length === 0, message: `${head}${extra}${fail}` };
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
    console.error("[staff] move_environment falhou", { code: error.code, message: error.message, details: error.details, hint: error.hint });
    return { message: `Não foi possível mover o ambiente. Motivo: ${error.message}${error.code ? ` (${error.code})` : ""}` };
  }
  const detail = { name: env.name, from: env.workspace_id, to: parsed.data.to };
  await audit({ workspaceId: env.workspace_id as string, userId: who.uid, environmentId: env.id as string, action: "environment.move", detail });
  await audit({ workspaceId: parsed.data.to, userId: who.uid, environmentId: env.id as string, action: "environment.move", detail });
  revalidatePath("/", "layout");
  return done(`Ambiente "${env.name}" movido.`);
}

/** Nome, tipo (time, cliente, pessoal) e arquivamento do workspace. */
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
  const { data: before, error: readError } = await admin.from("workspaces").select("archived_at").eq("id", workspaceId).maybeSingle();
  // Sem a migration 0025 não há tipo nem arquivamento: renomeia só.
  const nameOnly = Boolean(readError && isMissingSchema(readError));
  const { error } = await admin
    .from("workspaces")
    .update(nameOnly ? { name } : { kind, name, archived_at: archived === "sim" ? ((before?.archived_at as string | null) ?? new Date().toISOString()) : null })
    .eq("id", workspaceId);
  if (error) {
    if (isMissingSchema(error)) return MIGRATION;
    return { message: error.code === "23505" ? "Já existe um workspace com esse nome." : "Não foi possível salvar." };
  }
  await audit({ workspaceId, userId: who.uid, action: "workspace.update", detail: { name, kind, archived: archived === "sim" } });
  revalidatePath("/", "layout");
  return done("Workspace atualizado.");
}

/**
 * Exclui um workspace que ficou vazio. Regra: só exclui se não sobrou nada nele (membros, ambientes,
 * conversas, histórico, diagnósticos, coleções, WSDLs, avaliações, coletas, avisos e tokens). O
 * staff confirma digitando o nome. Os links de convite e a trilha de auditoria do próprio workspace
 * vão junto; a exclusão fica registrada na auditoria do workspace ativo de quem excluiu.
 */
export async function deleteWorkspace(_s: StaffState, formData: FormData): Promise<StaffState> {
  const parsed = z
    .object({ workspaceId: z.uuid(), confirm: z.string().trim().max(200) })
    .safeParse({ workspaceId: formData.get("workspaceId"), confirm: formData.get("confirm") ?? "" });
  if (!parsed.success) return { message: "Dados inválidos." };
  const who = await requireStaff();
  if (!who) return NOT_STAFF;
  if ("limited" in who) return { message: who.limited };
  const { workspaceId, confirm } = parsed.data;
  const admin = createAdminClient();
  const { data: ws } = await admin.from("workspaces").select("id, name").eq("id", workspaceId).maybeSingle();
  if (!ws) return { message: "Workspace não encontrado." };
  if (confirm !== (ws.name as string).trim()) return { message: "Digite o nome do workspace exatamente como aparece para confirmar." };

  const counts: Record<string, number> = {};
  for (const [table] of LEFTOVER_TABLES) {
    const { count, error } = await admin.from(table).select("*", { count: "exact", head: true }).eq("workspace_id", workspaceId);
    // Tabela de migration ainda não aplicada não tem dado para perder.
    if (error) {
      if (isMissingSchema(error)) continue;
      return { message: "Não foi possível conferir os dados do workspace. Nada foi excluído." };
    }
    counts[table] = count ?? 0;
  }
  const left = leftoverSummary(counts);
  if (left) return { message: `Ainda há dados neste workspace: ${left}. Mova ou remova antes de excluir. Nada foi excluído.` };

  const { error } = await admin.from("workspaces").delete().eq("id", workspaceId);
  if (error) {
    console.error("[staff] exclusão de workspace falhou", { code: error.code, message: error.message });
    return { message: `Não foi possível excluir o workspace. Motivo: ${error.message}` };
  }
  const active = await getActiveWorkspace();
  if (active && active.workspaceId !== workspaceId) {
    await audit({ workspaceId: active.workspaceId, userId: who.uid, action: "workspace.delete", detail: { name: ws.name, id: workspaceId } });
  }
  revalidatePath("/", "layout");
  redirect("/clientes");
}
