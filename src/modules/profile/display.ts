/**
 * Como o usuário aparece na tela (cabeçalho, menu e Perfil). Funções puras, testadas em
 * tests/profile-display.test.ts. Sem `server-only`: usadas também por componentes cliente.
 */

/** Nome para exibir: o nome cadastrado ou, sem ele, a parte do e-mail antes do "@". */
export function displayName(fullName: string | null | undefined, email: string): string {
  const name = (fullName ?? "").replace(/\s+/g, " ").trim();
  if (name) return name;
  return email.split("@")[0] || email || "Usuário";
}

/** Iniciais do avatar: primeira letra do primeiro e do último nome ("Bruno Henrique Santos" -> "BS"). */
export function initialsOf(name: string): string {
  const words = name
    .replace(/[^\p{L}\p{N}\s.]/gu, " ")
    .split(/[\s.]+/)
    .filter(Boolean);
  if (words.length === 0) return "?";
  const first = Array.from(words[0])[0] ?? "";
  const last = words.length > 1 ? (Array.from(words[words.length - 1])[0] ?? "") : "";
  return (first + last).toUpperCase() || "?";
}

/**
 * Matizes (OKLCH) dos avatares: oito tons distintos e bem visíveis nos dois temas (sem os
 * amarelados e esverdeados que ficam sem contraste). A escolha pelo nome é estável.
 */
export const AVATAR_HUES = [265, 295, 330, 15, 45, 150, 190, 230] as const;

/** Matiz do avatar para um nome: o mesmo nome sempre na mesma cor (sem diferenciar maiúsculas). */
export function avatarHue(label: string): number {
  let h = 0;
  for (const ch of label.trim().toLowerCase()) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return AVATAR_HUES[h % AVATAR_HUES.length];
}

export type WorkspaceRole = "owner" | "admin" | "member" | "viewer";

/** Mesmos rótulos da tela de Membros. */
export const ROLE_LABEL: Record<WorkspaceRole, string> = { owner: "Owner", admin: "Admin", member: "Membro", viewer: "Leitor" };
