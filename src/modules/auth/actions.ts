"use server";

import * as z from "zod";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { appOrigin } from "@/lib/app-origin";
import { findInvite } from "@/modules/workspaces/invites";
import { INVITE_STATE_MESSAGE, emailMatchesDomain, inviteState, inviteTokenPrefix } from "@/modules/workspaces/invite-token";
import { safeNextPath } from "./redirect";
import { describeChangePasswordError, describeResetError, describeSignupError } from "./errors";
import {
  ChangePasswordSchema,
  ForgotPasswordSchema,
  LoginSchema,
  SignupSchema,
  type AuthFormState,
  type PasswordFormState,
} from "./schemas";

const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "");

export async function login(
  _state: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = LoginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { errors: fieldErrors(parsed.error) };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error) {
    // Mensagem genérica: não revela se o e-mail existe.
    return { message: "E-mail ou senha inválidos." };
  }

  // Vindo de um link de convite, volta para ele (só caminho interno).
  redirect(safeNextPath(str(formData.get("next")), "/dashboard") ?? "/dashboard");
}

export async function signup(
  _state: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = SignupSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { errors: fieldErrors(parsed.error) };
  }

  const { name, email, password } = parsed.data;

  // Cadastro pelo link de convite: confere o link e o domínio antes de criar a conta. A marca
  // "invite" faz o banco não criar workspace pessoal (migration 0025); o aceite é feito no link.
  const inviteToken = str(formData.get("invite")).trim();
  let invite: { prefix: string; next: string } | null = null;
  if (inviteToken) {
    const found = await findInvite(inviteToken);
    if (!found) return { message: "Link de convite inválido." };
    const state = inviteState(found.invite);
    if (state !== "ativo") return { message: INVITE_STATE_MESSAGE[state] };
    if (!emailMatchesDomain(email, found.invite.allowed_domain)) {
      return { errors: { email: [`Este convite é só para e-mails @${found.invite.allowed_domain}.`] } };
    }
    invite = { prefix: inviteTokenPrefix(inviteToken), next: `/convite/${inviteToken}` };
  }

  const supabase = await createClient();

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: invite ? { full_name: name, invite: invite.prefix } : { full_name: name },
      emailRedirectTo: `${await appOrigin()}/auth/callback${invite ? `?next=${encodeURIComponent(invite.next)}` : ""}`,
    },
  });

  if (error) {
    // Só código e status (sem e-mail nem senha) para diagnosticar nos logs do servidor.
    console.error("[auth] cadastro recusado", { code: error.code, status: error.status });
    return { message: describeSignupError(error) };
  }

  // Com confirmação de e-mail ativa, não há sessão até o usuário confirmar.
  if (!data.session) {
    return {
      ok: true,
      message: invite
        ? "Conta criada. Enviamos um e-mail para confirmar o cadastro: abra o link e aceite o convite."
        : "Conta criada. Enviamos um e-mail para confirmar o cadastro: abra o link para entrar.",
    };
  }

  redirect(invite?.next ?? "/dashboard");
}

/**
 * "Esqueci minha senha": envia o link de redefinição. A resposta é sempre a mesma, exista ou não
 * conta para o e-mail, para a tela não servir de consulta de usuários.
 */
export async function requestPasswordReset(
  _state: PasswordFormState,
  formData: FormData,
): Promise<PasswordFormState> {
  const parsed = ForgotPasswordSchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${await appOrigin()}/auth/callback?next=/definir-senha`,
  });

  if (error) {
    console.error("[auth] redefinição não enviada", { code: error.code, status: error.status });
    return { message: describeResetError(error) };
  }
  return {
    ok: true,
    message: "Se existir uma conta com este e-mail, enviamos o link para criar uma nova senha. Ele vale por tempo limitado.",
  };
}

/**
 * Troca de senha de quem já está logado. Confere a senha atual antes (quem pega um computador
 * aberto não consegue trocar a senha) e encerra as outras sessões ao concluir.
 */
export async function changePassword(
  _state: PasswordFormState,
  formData: FormData,
): Promise<PasswordFormState> {
  const parsed = ChangePasswordSchema.safeParse({
    currentPassword: str(formData.get("currentPassword")),
    newPassword: str(formData.get("newPassword")),
    confirm: str(formData.get("confirm")),
  });
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return { message: "Sua sessão expirou. Entre de novo para trocar a senha." };

  const check = await supabase.auth.signInWithPassword({ email: user.email, password: parsed.data.currentPassword });
  if (check.error) {
    if (check.error.status === 429 || check.error.code === "over_request_rate_limit") {
      return { message: describeChangePasswordError(check.error) };
    }
    return { errors: { currentPassword: ["A senha atual não confere."] } };
  }

  const { error } = await supabase.auth.updateUser({ password: parsed.data.newPassword });
  if (error) {
    console.error("[auth] troca de senha recusada", { code: error.code, status: error.status });
    return { message: describeChangePasswordError(error) };
  }

  // Outros navegadores e dispositivos precisam entrar de novo com a senha nova.
  await supabase.auth.signOut({ scope: "others" });
  return { ok: true, message: "Senha alterada. Os outros dispositivos conectados foram desconectados." };
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

function fieldErrors(error: z.ZodError) {
  return z.flattenError(error).fieldErrors as NonNullable<AuthFormState>["errors"];
}
