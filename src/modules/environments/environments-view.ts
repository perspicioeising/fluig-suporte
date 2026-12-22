/**
 * Filtros, contagens e agrupamento da lista de Ambientes. Funções puras, testadas em
 * tests/environments-view.test.ts. Sem `server-only`: usadas pelo componente cliente.
 */
import type { AuthType, EnvironmentKind, EnvironmentSummary } from "./constants";

export type StatusFilter = "todos" | "ativos" | "inativos" | "sem-credencial" | "escrita";

export type EnvironmentFilters = {
  query: string;
  status: StatusFilter;
  auth: AuthType | "todas";
  /** Id do cliente (workspace) ou "todos". */
  client: string;
  /** Cliente, teste do time TOTVS ou todos. */
  kind: EnvironmentKind | "todos";
};

export const EMPTY_FILTERS: EnvironmentFilters = { query: "", status: "todos", auth: "todas", client: "todos", kind: "todos" };

const normalize = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Ambiente que usa credenciais e ainda não as tem cadastradas. */
export const missingCredentials = (e: Pick<EnvironmentSummary, "has_credentials" | "auth_type">) => !e.has_credentials && e.auth_type !== "none";

export function filterEnvironments<T extends EnvironmentSummary>(environments: T[], f: EnvironmentFilters): T[] {
  const words = normalize(f.query).split(/\s+/).filter(Boolean);
  return environments.filter((e) => {
    if (f.client !== "todos" && e.workspace_id !== f.client) return false;
    if (f.auth !== "todas" && e.auth_type !== f.auth) return false;
    if (f.kind !== "todos" && (e.environment_kind ?? "teste") !== f.kind) return false;
    if (f.status === "ativos" && !e.is_active) return false;
    if (f.status === "inativos" && e.is_active) return false;
    if (f.status === "sem-credencial" && !missingCredentials(e)) return false;
    if (f.status === "escrita" && !e.allow_write_methods) return false;
    const hay = normalize(`${e.name} ${e.base_url} ${e.workspace_name ?? ""}`);
    return words.every((w) => hay.includes(w));
  });
}

export function countEnvironments(environments: EnvironmentSummary[]) {
  return {
    total: environments.length,
    ativos: environments.filter((e) => e.is_active).length,
    inativos: environments.filter((e) => !e.is_active).length,
    semCredencial: environments.filter(missingCredentials).length,
    escrita: environments.filter((e) => e.allow_write_methods).length,
  };
}

export type EnvironmentGroup<T> = { id: string; name: string; items: T[] };

/**
 * Agrupa por cliente, em ordem alfabética do cliente e, dentro dele, do ambiente. O cliente do
 * ambiente em uso vem primeiro, para o que importa agora ficar no topo.
 */
export function groupByClient<T extends EnvironmentSummary>(environments: T[], currentId: string | null = null): EnvironmentGroup<T>[] {
  const groups = new Map<string, EnvironmentGroup<T>>();
  for (const e of environments) {
    const id = e.workspace_id ?? "sem-cliente";
    let g = groups.get(id);
    if (!g) {
      g = { id, name: e.workspace_name ?? "Sem cliente", items: [] };
      groups.set(id, g);
    }
    g.items.push(e);
  }
  const currentGroup = environments.find((e) => e.id === currentId)?.workspace_id ?? null;
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" });
  return [...groups.values()]
    .map((g) => ({ ...g, items: [...g.items].sort(byName) }))
    .sort((a, b) => Number(b.id === currentGroup) - Number(a.id === currentGroup) || byName(a, b));
}
