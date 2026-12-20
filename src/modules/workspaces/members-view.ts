/**
 * Ordenação e textos da tela de Membros. Funções puras, testadas em tests/members-view.test.ts.
 * Sem `server-only`: usadas pelo componente cliente.
 */

export type MemberRole = "owner" | "admin" | "member" | "viewer";

export const ROLE_ORDER: MemberRole[] = ["owner", "admin", "member", "viewer"];

export const ROLE_LABEL: Record<MemberRole, string> = { owner: "Owner", admin: "Admin", member: "Membro", viewer: "Leitor" };

/** Plural para o resumo ("2 owners · 1 leitor"). */
export const ROLE_PLURAL: Record<MemberRole, string> = { owner: "owners", admin: "admins", member: "membros", viewer: "leitores" };

/** O que cada papel pode fazer, em uma frase. */
export const ROLE_HINT: Record<MemberRole, string> = {
  owner: "Tudo, inclusive conceder e retirar o papel de owner.",
  admin: "Gerencia ambientes, credenciais e membros.",
  member: "Usa as ferramentas nos ambientes do workspace.",
  viewer: "Só consulta, sem alterar nada.",
};

/** Membros por papel (owner primeiro) e, no mesmo papel, por nome ou e-mail. */
export function sortMembers<T extends { role: MemberRole; name: string | null; email: string | null }>(members: T[]): T[] {
  const key = (m: T) => (m.name ?? m.email ?? "").toLocaleLowerCase("pt-BR");
  return [...members].sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) || key(a).localeCompare(key(b), "pt-BR"));
}

/** Pode remover este membro? Owner só sai se houver outro owner e quem remove puder mexer em owner. */
export function canRemoveMember(member: { role: MemberRole }, ownerCount: number, canGrantOwner: boolean): boolean {
  if (member.role !== "owner") return true;
  return canGrantOwner && ownerCount > 1;
}

/**
 * Separa os clientes em que o usuário participa dos demais (só faz sentido para a equipe TOTVS,
 * que enxerga todos). Mantém a ordem recebida dentro de cada grupo.
 */
export function splitClients<T extends { myRole: MemberRole | null }>(clients: T[]): { mine: T[]; others: T[] } {
  return { mine: clients.filter((c) => c.myRole !== null), others: clients.filter((c) => c.myRole === null) };
}
