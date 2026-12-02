"use server";

import * as z from "zod";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformRole } from "@/lib/platform";
import { audit } from "@/lib/security/audit";
import { hitRateLimit, rateLimitMessage } from "@/lib/security/rate-limit";

export type ActionState = { ok?: boolean; message?: string } | undefined;

const ROLE = z.enum(["owner", "admin", "member", "viewer"]);
const NO_PERMISSION = { message: "Você não tem permissão para gerenciar este cliente." };

/** Quem está agindo e o que pode no cliente: owner/admin do cliente ou admin TOTVS. */
async function authorize(workspaceId: string) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return null;
  const [{ data: mine }, platformRole] = await Promise.all([
    supabase.from("workspace_members").select("role").eq("workspace_id", workspaceId).eq("user_id", uid).maybeSingle(),
    getPlatformRole(),
  ]);
  const myRole = (mine?.role as string | undefined) ?? null;
  const isPlatformAdmin = platformRole === "admin";
  const canManage = isPlatformAdmin || myRole === "owner" || myRole === "admin";
  if (!canManage) return null;
  const rate = await hitRateLimit("membersWrite", uid);
  if (!rate.allowed) return { limited: rateLimitMessage(rate.retryAfterSeconds) } as const;
  // Só owner do cliente ou admin TOTVS concedem/retiram o papel de owner.
  return { uid, canGrantOwner: isPlatformAdmin || myRole === "owner", isPlatformAdmin } as const;
}

async function owners(workspaceId: string): Promise<number> {
  const { count } = await createAdminClient()
    .from("workspace_members")
    .select("user_id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId)
    .eq("role", "owner");
  return count ?? 0;
}

async function appOrigin(): Promise<string> {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/** Cria um cliente (workspace). Só admin TOTVS. Depois, convide o owner do cliente. */
export async function createWorkspace(_s: ActionState, formData: FormData): Promise<ActionState> {
  const name = z.string().trim().min(2, { error: "Informe o nome do cliente." }).max(120).safeParse(formData.get("name"));
  if (!name.success) return { message: name.error.issues[0]?.message };
  if ((await getPlatformRole()) !== "admin") return { message: "Só administradores TOTVS criam clientes." };
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const { data, error } = await createAdminClient()
    .from("workspaces")
    .insert({ name: name.data, created_by: auth.user?.id ?? null })
    .select("id")
    .single();
  if (error || !data) return { message: "Não foi possível criar o cliente." };
  await audit({ workspaceId: data.id as string, userId: auth.user?.id ?? null, action: "workspace.create", detail: { name: name.data } });
  revalidatePath("/clientes");
  return { ok: true, message: `Cliente "${name.data}" criado. Agora convide o responsável (owner).` };
}

/**
 * Adiciona alguém ao cliente pelo e-mail. Se a pessoa ainda não tem conta, envia o convite do
 * Supabase (ela define a senha no primeiro acesso e não ganha workspace pessoal).
 */
export async function addMember(_s: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z
    .object({ workspaceId: z.uuid(), email: z.email({ error: "E-mail inválido." }).trim().toLowerCase(), role: ROLE })
    .safeParse({ workspaceId: formData.get("workspaceId"), email: formData.get("email"), role: formData.get("role") });
  if (!parsed.success) return { message: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const { workspaceId, email, role } = parsed.data;
  const who = await authorize(workspaceId);
  if (!who) return NO_PERMISSION;
  if ("limited" in who) return { message: who.limited };
  if (role === "owner" && !who.canGrantOwner) return { message: "Só o owner do cliente ou um admin TOTVS concede o papel de owner." };

  const admin = createAdminClient();
  // ilike sem curingas: "_" e "%" do e-mail são escapados (igualdade sem diferenciar maiúsculas).
  const exact = email.replace(/[\\%_]/g, (c) => `\\${c}`);
  const { data: profile } = await admin.from("profiles").select("id").ilike("email", exact).limit(1).maybeSingle();
  let userId = (profile?.id as string | undefined) ?? null;
  let invited = false;
  if (!userId) {
    const { data, error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: `${await appOrigin()}/definir-senha` });
    if (error || !data.user) return { message: "Não foi possível enviar o convite. Confira o e-mail e as configurações de e-mail do Supabase." };
    userId = data.user.id;
    invited = true;
  }
  const { error } = await admin.from("workspace_members").upsert({ workspace_id: workspaceId, user_id: userId, role }, { onConflict: "workspace_id,user_id" });
  if (error) return { message: "Não foi possível adicionar o membro." };
  await audit({ workspaceId, userId: who.uid, action: "member.add", detail: { email, role, invited } });
  revalidatePath("/clientes");
  return { ok: true, message: invited ? `Convite enviado para ${email}.` : `${email} adicionado como ${role}.` };
}

export async function updateMemberRole(_s: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z
    .object({ workspaceId: z.uuid(), userId: z.uuid(), role: ROLE })
    .safeParse({ workspaceId: formData.get("workspaceId"), userId: formData.get("userId"), role: formData.get("role") });
  if (!parsed.success) return { message: "Dados inválidos." };
  const { workspaceId, userId, role } = parsed.data;
  const who = await authorize(workspaceId);
  if (!who) return NO_PERMISSION;
  if ("limited" in who) return { message: who.limited };
  const admin = createAdminClient();
  const { data: current } = await admin.from("workspace_members").select("role").eq("workspace_id", workspaceId).eq("user_id", userId).maybeSingle();
  if (!current) return { message: "Membro não encontrado." };
  if ((role === "owner" || current.role === "owner") && !who.canGrantOwner) return { message: "Só o owner do cliente ou um admin TOTVS mexe no papel de owner." };
  if (current.role === "owner" && role !== "owner" && (await owners(workspaceId)) <= 1) return { message: "O cliente precisa de pelo menos um owner." };
  await admin.from("workspace_members").update({ role }).eq("workspace_id", workspaceId).eq("user_id", userId);
  await audit({ workspaceId, userId: who.uid, action: "member.role", detail: { member: userId, from: current.role, to: role } });
  revalidatePath("/clientes");
  return { ok: true, message: "Papel atualizado." };
}

export async function removeMember(formData: FormData): Promise<void> {
  const parsed = z.object({ workspaceId: z.uuid(), userId: z.uuid() }).safeParse({ workspaceId: formData.get("workspaceId"), userId: formData.get("userId") });
  if (!parsed.success) return;
  const { workspaceId, userId } = parsed.data;
  const who = await authorize(workspaceId);
  if (!who || "limited" in who) return;
  const admin = createAdminClient();
  const { data: current } = await admin.from("workspace_members").select("role").eq("workspace_id", workspaceId).eq("user_id", userId).maybeSingle();
  if (!current) return;
  if (current.role === "owner" && (!who.canGrantOwner || (await owners(workspaceId)) <= 1)) return;
  await admin.from("workspace_members").delete().eq("workspace_id", workspaceId).eq("user_id", userId);
  await audit({ workspaceId, userId: who.uid, action: "member.remove", detail: { member: userId, role: current.role } });
  revalidatePath("/clientes");
}

/**
 * Analista TOTVS entra no cliente como admin para poder alterar ambientes e credenciais. Fica
 * registrado na auditoria do cliente; para sair, remova-se em Membros.
 */
export async function joinAsAdmin(formData: FormData): Promise<void> {
  const ws = z.uuid().safeParse(formData.get("workspaceId"));
  if (!ws.success || !(await getPlatformRole())) return;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return;
  await createAdminClient()
    .from("workspace_members")
    .upsert({ workspace_id: ws.data, user_id: auth.user.id, role: "admin" }, { onConflict: "workspace_id,user_id", ignoreDuplicates: true });
  await audit({ workspaceId: ws.data, userId: auth.user.id, action: "staff.join", detail: { role: "admin" } });
  revalidatePath("/", "layout");
}
