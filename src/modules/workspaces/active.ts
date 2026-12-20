/**
 * Workspace ativo: o escolhido (cookie), se a pessoa ainda participa dele e ele não está arquivado;
 * senão o mais antigo não arquivado; senão o mais antigo. Função pura, testada em
 * tests/workspace-invites.test.ts. Sem `server-only`: o cookie e o tipo também servem ao cliente.
 */

export const WORKSPACE_COOKIE = "fis-ws";

export type WorkspaceKind = "time" | "cliente" | "pessoal";

export const KIND_LABEL: Record<WorkspaceKind, string> = { time: "Time TOTVS", cliente: "Cliente", pessoal: "Pessoal" };

export type Membership = { workspaceId: string; role: "owner" | "admin" | "member" | "viewer"; since: string; archived: boolean };

export function pickActiveWorkspace<T extends Membership>(memberships: T[], preferredId: string | null | undefined): T | null {
  const byAge = [...memberships].sort((a, b) => a.since.localeCompare(b.since));
  const preferred = preferredId ? byAge.find((m) => m.workspaceId === preferredId && !m.archived) : undefined;
  return preferred ?? byAge.find((m) => !m.archived) ?? byAge[0] ?? null;
}

/** Erro de coluna ou tabela que ainda não existe (migration não aplicada). */
export function isMissingSchema(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return error.code === "42703" || error.code === "42P01" || error.code === "PGRST204" || error.code === "PGRST205" || /does not exist|could not find/i.test(error.message ?? "");
}
