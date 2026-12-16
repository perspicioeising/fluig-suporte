/**
 * Traduz erros do Supabase Auth em mensagens que dizem ao usuário o que fazer. Antes todo erro de
 * cadastro virava "Não foi possível criar a conta", e quem tinha senha fraca para a política do
 * projeto ou batia no limite de e-mails não sabia o motivo. Funções puras: sem rede, fáceis de testar.
 * Nenhuma mensagem confirma se um e-mail já tem conta (evita enumeração de usuários).
 */
export type AuthErrorLike = { code?: string; message?: string; status?: number; reasons?: string[] };

const RATE_LIMIT = "Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo.";

function isRateLimit(e: AuthErrorLike) {
  return e.status === 429 || e.code === "over_request_rate_limit" || e.code === "over_email_send_rate_limit";
}

/** A política de senha do projeto (Supabase) pode ser mais rígida que a do app: diz qual regra falhou. */
function weakPasswordMessage(e: AuthErrorLike): string {
  const reasons = e.reasons ?? [];
  const parts: string[] = [];
  if (reasons.includes("length")) parts.push("é curta demais");
  if (reasons.includes("characters")) parts.push("precisa misturar letras maiúsculas e minúsculas, números e símbolos");
  if (reasons.includes("pwned")) parts.push("já apareceu em vazamentos de dados");
  return parts.length > 0
    ? `A senha ${parts.join(" e ")}. Escolha outra.`
    : "Essa senha é fraca ou já apareceu em vazamentos. Escolha outra.";
}

export function describeSignupError(e: AuthErrorLike): string {
  if (isRateLimit(e)) return RATE_LIMIT;
  if (e.code === "weak_password") return weakPasswordMessage(e);
  if (e.code === "email_address_invalid") return "O e-mail informado não foi aceito. Confira o endereço.";
  if (e.code === "signup_disabled") return "O cadastro está desativado. Peça um convite ao responsável pelo seu cliente.";
  if (e.code === "user_already_exists" || e.code === "email_exists") {
    return "Não foi possível criar a conta com este e-mail. Se você já tem cadastro, entre ou use “Esqueci minha senha”.";
  }
  return "Não foi possível criar a conta agora. Confira os dados e tente de novo.";
}

export function describeResetError(e: AuthErrorLike): string {
  if (isRateLimit(e)) return RATE_LIMIT;
  return "Não foi possível enviar o e-mail agora. Tente de novo em alguns minutos.";
}

export function describeChangePasswordError(e: AuthErrorLike): string {
  if (isRateLimit(e)) return RATE_LIMIT;
  if (e.code === "weak_password") return weakPasswordMessage(e);
  if (e.code === "same_password") return "A nova senha deve ser diferente da atual.";
  if (e.code === "reauthentication_needed" || e.code === "reauthentication_not_valid") {
    return "Por segurança, saia e entre de novo antes de trocar a senha.";
  }
  return "Não foi possível alterar a senha agora. Tente de novo.";
}
