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
export function filterStaffUsers<T extends U>(users: T[], workspaces: Map<string, W>, query: string, filter: UserFilter, workspaceId?: string): T[] {
  const words = norm(query).split(/\s+/).filter(Boolean);
  return users.filter((u) => {
    if (workspaceId && !u.memberships.some((m) => m.workspaceId === workspaceId)) return false;
    const ws = u.memberships.map((m) => workspaces.get(m.workspaceId)).filter((w): w is W => Boolean(w));
    if (filter === "sem-workspace" && ws.some((w) => !w.archived)) return false;
    if (filter === "sem-time" && ws.some((w) => w.kind === "time" && !w.archived)) return false;
    if (words.length === 0) return true;
    const hay = norm(`${u.name ?? ""} ${u.email ?? ""} ${ws.map((w) => w.name).join(" ")}`);
    return words.every((x) => hay.includes(x));
  });
}

/** Dados que impedem excluir um workspace (regra: só exclui se não sobrou nada), em ordem de exibição. */
export const LEFTOVER_TABLES: [table: string, one: string, many: string][] = [
  ["workspace_members", "membro", "membros"],
  ["fluig_environments", "ambiente", "ambientes"],
  ["ai_conversations", "conversa do assistente", "conversas do assistente"],
  ["request_history", "registro do histórico", "registros do histórico"],
  ["diagnostics", "diagnóstico", "diagnósticos"],
  ["collections", "coleção", "coleções"],
  ["saved_requests", "requisição salva", "requisições salvas"],
  ["soap_wsdls", "WSDL", "WSDLs"],
  ["ai_feedback", "avaliação", "avaliações"],
  ["monitoring_snapshots", "coleta do Monitoramento", "coletas do Monitoramento"],
  ["notifications", "aviso", "avisos"],
  ["widget_tokens", "token do widget", "tokens do widget"],
];

/** Texto com o que sobrou ("2 conversas do assistente, 1 coleção"); vazio quando não sobrou nada. */
export function leftoverSummary(counts: Record<string, number>): string {
  return LEFTOVER_TABLES.filter(([t]) => (counts[t] ?? 0) > 0)
    .map(([t, one, many]) => `${counts[t]} ${counts[t] === 1 ? one : many}`)
    .join(", ");
}

/** Fatia da página (1 em diante) e total de páginas; página fora do intervalo vai para a última. */
export function paginate<T>(list: T[], page: number, size: number): { items: T[]; page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(list.length / size));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  return { items: list.slice((current - 1) * size, current * size), page: current, pages };
}

/** Ordem da lista de workspaces: times, clientes, pessoais; arquivados no fim; por nome. */
export function sortStaffWorkspaces<T extends W>(list: T[]): T[] {
  const rank: Record<WorkspaceKind, number> = { time: 0, cliente: 1, pessoal: 2 };
  return [...list].sort(
    (a, b) => Number(a.archived) - Number(b.archived) || rank[a.kind] - rank[b.kind] || a.name.localeCompare(b.name, "pt-BR"),
  );
}
