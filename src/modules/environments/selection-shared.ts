import type { AuthType } from "./constants";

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
};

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
