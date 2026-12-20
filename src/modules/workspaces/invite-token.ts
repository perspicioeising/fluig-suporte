import { createHash, randomBytes } from "node:crypto";

/**
 * Links de convite (migration 0025). O token vai só no link; o banco guarda o SHA-256 e o começo
 * (para reconhecer o link na tela). Funções puras, testadas em tests/workspace-invites.test.ts.
 */

export const INVITE_PREFIX = "hbi_";
const TOKEN = /^hbi_[A-Za-z0-9_-]{32,64}$/;

export function generateInviteToken(): string {
  return `${INVITE_PREFIX}${randomBytes(24).toString("base64url")}`;
}

export function isInviteTokenShape(token: string): boolean {
  return TOKEN.test(token);
}

export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** Início do token mostrado na lista ("hbi_AbCd1234…"). Não basta para usar o link. */
export function inviteTokenPrefix(token: string): string {
  return token.slice(0, INVITE_PREFIX.length + 8);
}

/** Domínio digitado pelo admin: sem "@", minúsculo, só letras, números, hífen e ponto. Null se vazio ou inválido. */
export function normalizeDomain(raw: string | null | undefined): string | null {
  const d = (raw ?? "").trim().toLowerCase().replace(/^@+/, "");
  if (!d) return null;
  return /^([a-z0-9-]+\.)+[a-z]{2,}$/.test(d) ? d : null;
}

/** O e-mail é do domínio (ou de um subdomínio dele)? Domínio null aceita qualquer e-mail. */
export function emailMatchesDomain(email: string, domain: string | null): boolean {
  if (!domain) return true;
  const host = email.trim().toLowerCase().split("@").pop() ?? "";
  if (!email.includes("@") || !host) return false;
  return host === domain || host.endsWith(`.${domain}`);
}

/** Mesma regra de `private.is_totvs_email` (migration 0025): sem workspace pessoal no cadastro. */
export const TOTVS_DOMAINS = ["totvs.com.br", "totvs.com", "fluig.com"] as const;

export function isTotvsEmail(email: string): boolean {
  return TOTVS_DOMAINS.some((d) => emailMatchesDomain(email, d));
}

export type InviteState = "ativo" | "expirado" | "esgotado" | "revogado";

export function inviteState(
  invite: { expires_at: string; revoked_at: string | null; max_uses: number | null; uses: number },
  now: Date = new Date(),
): InviteState {
  if (invite.revoked_at) return "revogado";
  if (Date.parse(invite.expires_at) <= now.getTime()) return "expirado";
  if (invite.max_uses !== null && invite.uses >= invite.max_uses) return "esgotado";
  return "ativo";
}

export const INVITE_STATE_MESSAGE: Record<Exclude<InviteState, "ativo">, string> = {
  expirado: "Este link de convite venceu. Peça um novo a quem enviou.",
  esgotado: "Este link de convite já foi usado o número máximo de vezes. Peça um novo a quem enviou.",
  revogado: "Este link de convite foi cancelado. Peça um novo a quem enviou.",
};

export { INVITE_DAYS } from "./invite-shared";
