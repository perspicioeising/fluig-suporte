"use server";

import * as z from "zod";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { appOrigin } from "@/lib/app-origin";
import { getPlatformRole } from "@/lib/platform";
import { audit } from "@/lib/security/audit";
import { hitRateLimit, rateLimitMessage } from "@/lib/security/rate-limit";
import { ENV_COOKIE } from "@/modules/environments/selection-shared";
import { WORKSPACE_COOKIE, isMissingSchema } from "./active";
import { findInvite } from "./invites";
import {
  INVITE_DAYS,
  INVITE_STATE_MESSAGE,
  emailMatchesDomain,
  generateInviteToken,
  hashInviteToken,
  inviteState,
  inviteTokenPrefix,
  normalizeDomain,
} from "./invite-token";

export type ActionState = { ok?: boolean; message?: string; link?: string } | undefined;

const ROLE = z.enum(["owner", "admin", "member", "viewer"]);
const NO_PERMISSION = { message: "Você não tem permissão para gerenciar este workspace." };
const YEAR = 365 * 24 * 3600;
const cookieOptions = () => ({ path: "/", maxAge: YEAR, sameSite: "lax" as const, httpOnly: true, secure: process.env.NODE_ENV === "production" });

/** Quem está agindo e o que pode no workspace: owner/admin do workspace ou admin TOTVS. */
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
  // Só owner do workspace ou admin TOTVS concedem/retiram o papel de owner.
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

/** Cria um workspace (time TOTVS ou cliente). Só admin TOTVS. Depois, convide as pessoas. */
export async function createWorkspace(_s: ActionState, formData: FormData): Promise<ActionState> {
  const name = z.string().trim().min(2, { error: "Informe o nome do workspace." }).max(120).safeParse(formData.get("name"));
  if (!name.success) return { message: name.error.issues[0]?.message };
  const kind = z.enum(["time", "cliente"]).catch("cliente").parse(formData.get("kind"));
  if ((await getPlatformRole()) !== "admin") return { message: "Só administradores TOTVS criam workspaces." };
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const admin = createAdminClient();
  const row = { name: name.data, created_by: auth.user?.id ?? null };
  let result = await admin.from("workspaces").insert({ ...row, kind }).select("id").single();
  // Sem a migration 0025 não há a coluna kind: cria do jeito antigo.
  if (result.error && isMissingSchema(result.error)) result = await admin.from("workspaces").insert(row).select("id").single();
  const { data, error } = result;
  if (error || !data) return { message: "Não foi possível criar o workspace." };
  await audit({ workspaceId: data.id as string, userId: auth.user?.id ?? null, action: "workspace.create", detail: { name: name.data, kind } });
  revalidatePath("/clientes");
  return { ok: true, message: `Workspace "${name.data}" criado. Agora convide as pessoas (por e-mail ou link).` };
}

/**
 * Adiciona alguém ao workspace pelo e-mail. Se a pessoa ainda não tem conta, envia o convite do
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
  if (role === "owner" && !who.canGrantOwner) return { message: "Só o owner do workspace ou um admin TOTVS concede o papel de owner." };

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
  if ((role === "owner" || current.role === "owner") && !who.canGrantOwner) return { message: "Só o owner do workspace ou um admin TOTVS mexe no papel de owner." };
  if (current.role === "owner" && role !== "owner" && (await owners(workspaceId)) <= 1) return { message: "O workspace precisa de pelo menos um owner." };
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
 * Reenvia o convite para quem foi adicionado e nunca entrou no app. Owner/admin do workspace ou
 * equipe da plataforma. Usa o convite do Supabase (e-mail para definir a senha). Conta já
 * confirmada o Supabase não reconvida: a mensagem orienta a usar "Esqueci minha senha".
 */
export async function resendInvite(_s: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({ workspaceId: z.uuid(), userId: z.uuid() }).safeParse({ workspaceId: formData.get("workspaceId"), userId: formData.get("userId") });
  if (!parsed.success) return { message: "Dados inválidos." };
  const { workspaceId, userId } = parsed.data;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return NO_PERMISSION;
  const [{ data: mine }, platformRole] = await Promise.all([
    supabase.from("workspace_members").select("role").eq("workspace_id", workspaceId).eq("user_id", uid).maybeSingle(),
    getPlatformRole(),
  ]);
  if (!(platformRole !== null || mine?.role === "owner" || mine?.role === "admin")) return NO_PERMISSION;
  const [mineRate, targetRate] = await Promise.all([hitRateLimit("membersWrite", uid), hitRateLimit("inviteResend", userId)]);
  if (!mineRate.allowed) return { message: rateLimitMessage(mineRate.retryAfterSeconds) };
  if (!targetRate.allowed) return { message: "Esta pessoa já recebeu o convite 3 vezes na última hora. Aguarde antes de reenviar." };

  const admin = createAdminClient();
  const { data: member } = await admin.from("workspace_members").select("user_id").eq("workspace_id", workspaceId).eq("user_id", userId).maybeSingle();
  if (!member) return { message: "A pessoa não está neste workspace." };
  const { data: target, error: readError } = await admin.auth.admin.getUserById(userId);
  const email = target?.user?.email;
  if (readError || !email) return { message: "Não foi possível ler a conta da pessoa." };
  if (target.user.last_sign_in_at) return { message: "Esta pessoa já entrou no app. Se esqueceu a senha, use \"Esqueci minha senha\" no login." };

  const { error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: `${await appOrigin()}/definir-senha` });
  if (error) {
    // Conta já confirmada: o Supabase não reconvida. O link de "esqueci minha senha" precisa ser
    // pedido no navegador da própria pessoa (o código só vale onde foi pedido).
    console.error("[workspaces] reenvio de convite recusado", { code: error.code, status: error.status });
    if (error.code === "email_exists" || /already been registered/i.test(error.message)) {
      return { message: `O Supabase não reenvia o convite para ${email} porque a conta já está confirmada. Peça para a pessoa usar "Esqueci minha senha" no login.` };
    }
    return { message: "Não foi possível reenviar o convite. Confira as configurações de e-mail do Supabase." };
  }
  await audit({ workspaceId, userId: uid, action: "member.invite_resend", detail: { member: userId, email } });
  return { ok: true, message: `Convite reenviado para ${email}.` };
}

/**
 * Analista TOTVS entra no workspace como admin para poder alterar ambientes e credenciais. Fica
 * registrado na auditoria do workspace; para sair, remova-se em Workspaces.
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

/**
 * Troca o workspace ativo (menu da conta). Só aceita workspace de que a pessoa participa (RLS). Se
 * o ambiente selecionado no cabeçalho é de outro workspace, passa para o primeiro ambiente do novo.
 */
export async function selectWorkspace(workspaceId: string): Promise<{ ok: boolean }> {
  const id = z.uuid().safeParse(workspaceId);
  if (!id.success) return { ok: false };
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false };
  const { data: member } = await supabase.from("workspace_members").select("workspace_id").eq("workspace_id", id.data).eq("user_id", auth.user.id).maybeSingle();
  if (!member) return { ok: false };
  const jar = await cookies();
  jar.set(WORKSPACE_COOKIE, id.data, cookieOptions());
  const currentEnv = jar.get(ENV_COOKIE)?.value;
  const { data: envs } = await supabase.from("fluig_environments").select("id").eq("workspace_id", id.data).order("name");
  const ids = (envs ?? []).map((e) => e.id as string);
  if (!currentEnv || !ids.includes(currentEnv)) {
    if (ids[0]) jar.set(ENV_COOKIE, ids[0], cookieOptions());
    else jar.delete(ENV_COOKIE);
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------
// Links de convite (migration 0025)
// ---------------------------------------------------------------------------------------------

const INVITE_TABLE_MISSING = { message: "Links de convite exigem a migration 0025 aplicada no Supabase." };

export async function createInvite(_s: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z
    .object({
      workspaceId: z.uuid(),
      role: z.enum(["admin", "member", "viewer"]),
      days: z.coerce.number().int().refine((d) => (INVITE_DAYS as readonly number[]).includes(d), { error: "Validade inválida." }),
      maxUses: z.preprocess((v) => (v === "" || v === null ? undefined : v), z.coerce.number().int().min(1).max(500).optional()),
      domain: z.string().trim().max(120).optional(),
    })
    .safeParse({
      workspaceId: formData.get("workspaceId"),
      role: formData.get("role"),
      days: formData.get("days"),
      maxUses: formData.get("maxUses"),
      domain: formData.get("domain") ?? undefined,
    });
  if (!parsed.success) return { message: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const { workspaceId, role, days, maxUses, domain: rawDomain } = parsed.data;
  const domain = normalizeDomain(rawDomain);
  if (rawDomain && !domain) return { message: "Domínio inválido. Use só o domínio, por exemplo totvs.com.br." };
  const who = await authorize(workspaceId);
  if (!who) return NO_PERMISSION;
  if ("limited" in who) return { message: who.limited };

  const token = generateInviteToken();
  const { error } = await createAdminClient()
    .from("workspace_invites")
    .insert({
      workspace_id: workspaceId,
      token_hash: hashInviteToken(token),
      token_prefix: inviteTokenPrefix(token),
      role,
      allowed_domain: domain,
      expires_at: new Date(Date.now() + days * 86_400_000).toISOString(),
      max_uses: maxUses ?? null,
      created_by: who.uid,
    });
  if (error) return isMissingSchema(error) ? INVITE_TABLE_MISSING : { message: "Não foi possível criar o link de convite." };
  await audit({ workspaceId, userId: who.uid, action: "invite.create", detail: { prefix: inviteTokenPrefix(token), role, days, max_uses: maxUses ?? null, domain } });
  revalidatePath("/clientes");
  return { ok: true, message: "Link criado. Copie agora: ele não aparece de novo.", link: `${await appOrigin()}/convite/${token}` };
}

export async function revokeInvite(formData: FormData): Promise<void> {
  const parsed = z.object({ workspaceId: z.uuid(), inviteId: z.uuid() }).safeParse({ workspaceId: formData.get("workspaceId"), inviteId: formData.get("inviteId") });
  if (!parsed.success) return;
  const who = await authorize(parsed.data.workspaceId);
  if (!who || "limited" in who) return;
  const { data } = await createAdminClient()
    .from("workspace_invites")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", parsed.data.inviteId)
    .eq("workspace_id", parsed.data.workspaceId)
    .is("revoked_at", null)
    .select("token_prefix")
    .maybeSingle();
  if (data) await audit({ workspaceId: parsed.data.workspaceId, userId: who.uid, action: "invite.revoke", detail: { prefix: data.token_prefix } });
  revalidatePath("/clientes");
}

/** Aceite do link por quem já está logado: entra no workspace com o papel do convite. */
export async function acceptInvite(_s: ActionState, formData: FormData): Promise<ActionState> {
  const token = z.string().trim().max(100).catch("").parse(formData.get("token"));
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const user = auth.user;
  if (!user?.email) return { message: "Entre na sua conta para aceitar o convite." };
  const rate = await hitRateLimit("membersWrite", user.id);
  if (!rate.allowed) return { message: rateLimitMessage(rate.retryAfterSeconds) };

  const found = await findInvite(token);
  if (!found) return { message: "Link de convite inválido." };
  const { invite } = found;
  const state = inviteState(invite);
  if (state !== "ativo") return { message: INVITE_STATE_MESSAGE[state] };
  if (!emailMatchesDomain(user.email, invite.allowed_domain)) {
    return { message: `Este convite é só para e-mails @${invite.allowed_domain}. Você entrou como ${user.email}.` };
  }

  const admin = createAdminClient();
  const { data: existing } = await admin.from("workspace_members").select("role").eq("workspace_id", invite.workspace_id).eq("user_id", user.id).maybeSingle();
  if (!existing) {
    const { error } = await admin.from("workspace_members").insert({ workspace_id: invite.workspace_id, user_id: user.id, role: invite.role });
    if (error) return { message: "Não foi possível entrar no workspace. Tente de novo." };
    // Conta o uso só quando o valor não mudou desde a leitura (dois aceites ao mesmo tempo não somam um só).
    await admin.from("workspace_invites").update({ uses: invite.uses + 1 }).eq("id", invite.id).eq("uses", invite.uses);
    await audit({ workspaceId: invite.workspace_id, userId: user.id, action: "invite.accept", detail: { prefix: invite.token_prefix, role: invite.role } });
  }
  (await cookies()).set(WORKSPACE_COOKIE, invite.workspace_id, cookieOptions());
  revalidatePath("/", "layout");
  redirect("/dashboard");
}
