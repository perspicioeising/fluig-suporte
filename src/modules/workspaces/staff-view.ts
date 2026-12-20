/**
 * Filtros da visão Pessoas da tela Workspaces (staff). Funções puras (sem `server-only`), testadas em
 * tests/workspace-invites.test.ts.
 */
import type { WorkspaceKind } from "./active";

type W = { id: string; name: string; kind: WorkspaceKind; archived: boolean };
type U = { name: string | null; email: string | null; memberships: { workspaceId: string }[] };

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export type UserFilter = "todos" | "sem-time" | "sem-workspace";

/** Busca por nome, e-mail ou workspace (todas as palavras) e filtro por situação. */
export function filterStaffUsers<T extends U>(users: T[], workspaces: Map<string, W>, query: string, filter: UserFilter): T[] {
  const words = norm(query).split(/\s+/).filter(Boolean);
  return users.filter((u) => {
    const ws = u.memberships.map((m) => workspaces.get(m.workspaceId)).filter((w): w is W => Boolean(w));
    if (filter === "sem-workspace" && ws.some((w) => !w.archived)) return false;
    if (filter === "sem-time" && ws.some((w) => w.kind === "time" && !w.archived)) return false;
    if (words.length === 0) return true;
    const hay = norm(`${u.name ?? ""} ${u.email ?? ""} ${ws.map((w) => w.name).join(" ")}`);
    return words.every((x) => hay.includes(x));
  });
}

/** Ordem da lista de workspaces: times, clientes, pessoais; arquivados no fim; por nome. */
export function sortStaffWorkspaces<T extends W>(list: T[]): T[] {
  const rank: Record<WorkspaceKind, number> = { time: 0, cliente: 1, pessoal: 2 };
  return [...list].sort(
    (a, b) => Number(a.archived) - Number(b.archived) || rank[a.kind] - rank[b.kind] || a.name.localeCompare(b.name, "pt-BR"),
  );
}
