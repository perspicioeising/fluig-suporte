import { createHash, randomBytes } from "node:crypto";

/**
 * Token do widget do Fluig: "hbw_" + 32 bytes aleatórios em base64url. Só o hash SHA-256 é gravado;
 * o prefixo (12 caracteres) identifica o token na tela sem revelá-lo. Funções puras, testadas.
 */
export const TOKEN_PREFIX = "hbw_";
const TOKEN_RE = /^hbw_[A-Za-z0-9_-]{43}$/;

export function generateWidgetToken(): { token: string; hash: string; prefix: string } {
  const token = `${TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
  return { token, hash: hashWidgetToken(token), prefix: token.slice(0, 12) };
}

export function hashWidgetToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** Lê "Authorization: Bearer hbw_..." (formato do Custom Authentication do Fluig). Inválido: null. */
export function readBearerToken(header: string | null): string | null {
  const m = /^Bearer\s+(\S+)$/i.exec((header ?? "").trim());
  const token = m?.[1] ?? null;
  return token && TOKEN_RE.test(token) ? token : null;
}
