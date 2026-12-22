import type { AuthType, EnvironmentKind } from "./constants";

/** Cookies do ambiente selecionado (só ids; nada sensível). */
export const ENV_COOKIE = "fis-env";
export const RECENT_COOKIE = "fis-env-recent";
export const MAX_RECENT = 6;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseRecent(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw.split(",").filter((id) => UUID.test(id)).slice(0, MAX_RECENT);
}

/** Coloca o id na frente da lista de recentes, sem repetir. */
export function pushRecent(list: string[], id: string): string[] {
  return [id, ...list.filter((x) => x !== id)].slice(0, MAX_RECENT);
}

/** Um ambiente no seletor do cabeçalho (seguro para o navegador). */
export type EnvironmentOption = {
  id: string;
  name: string;
  host: string;
  /** Cliente (workspace) do ambiente. */
  workspace: string | null;
  authType: AuthType;
  active: boolean;
  hasCredentials: boolean;
  /** Abre a sessão do portal (Monitoramento, DevTools, SOAP com usuário e senha). */
  portal: boolean;
  /** Situação na última coleta do Monitoramento. */
  status: "ok" | "atencao" | "critico" | null;
  /** Workspace do ambiente (agrupamento no seletor). */
  workspaceId?: string | null;
  /** Owner/admin do workspace do ambiente: pode abrir a edição direto do seletor. */
  canManage?: boolean;
  /** Cliente ou teste do time TOTVS (migration 0029); ausente conta como teste. */
  kind?: EnvironmentKind;
};

/** O que a tela atual precisa do ambiente: portal (Monitoramento, DevTools), API (Catálogo) ou nada. */
export type ScreenRequirement = { need: "portal" | "api"; screen: string } | null;

export function requirementFor(pathname: string, aba: string | null): ScreenRequirement {
  if (pathname.startsWith("/monitoramento")) return { need: "portal", screen: "o Monitoramento" };
  if (pathname.startsWith("/analise") && aba === "devtools") return { need: "portal", screen: "o DevTools" };
  if (pathname.startsWith("/catalogo")) return { need: "api", screen: "o Catálogo" };
  return null;
}

/** Por que o ambiente não serve para a tela atual (texto curto), ou null quando serve. */
export function unmetReason(o: EnvironmentOption, req: ScreenRequirement): string | null {
  if (!o.active) return "Inativo: não executa chamadas nem coletas.";
  if (!req) return null;
  if (req.need === "portal" && !o.portal) return `Sem acesso ao portal, que ${req.screen} precisa.`;
  if (req.need === "api" && !o.hasCredentials && !o.portal) return `Sem credenciais, que ${req.screen} precisa para testar.`;
  return null;
}

/** Filtros rápidos do seletor. */
export type SwitcherFilter = "todos" | "favoritos" | "alerta" | "clientes" | "testes";
export function matchesFilter(o: EnvironmentOption, f: SwitcherFilter, favorites: string[]): boolean {
  if (f === "favoritos") return favorites.includes(o.id);
  if (f === "alerta") return o.status === "atencao" || o.status === "critico";
  if (f === "clientes") return o.kind === "cliente";
  if (f === "testes") return (o.kind ?? "teste") === "teste";
  return true;
}

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Busca por nome, endereço ou cliente; todas as palavras precisam aparecer. */
export function filterOptions(options: EnvironmentOption[], query: string): EnvironmentOption[] {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return options;
  return options.filter((o) => {
    const hay = norm(`${o.name} ${o.host} ${o.workspace ?? ""}`);
    return words.every((w) => hay.includes(w));
  });
}

/**
 * Escolhe o ambiente de uma tela entre os que ela aceita (`candidates`): o da URL, senão o
 * selecionado no cabeçalho, senão o primeiro. Null quando nenhum serve.
 */
export function resolveEnvironmentId(candidates: { id: string }[], urlEnv: string | undefined, selectedId: string | null): string | null {
  if (urlEnv && candidates.some((c) => c.id === urlEnv)) return urlEnv;
  if (selectedId && candidates.some((c) => c.id === selectedId)) return selectedId;
  return candidates[0]?.id ?? null;
}
