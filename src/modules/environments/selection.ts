import "server-only";
import { cookies } from "next/headers";
import { hasPortalAccess, type EnvironmentSummary } from "./constants";
import { ENV_COOKIE, RECENT_COOKIE, parseRecent, type EnvironmentOption } from "./selection-shared";

/**
 * Ambiente selecionado no cabeçalho, válido para todas as telas. Guardado em cookie (só o id; o
 * acesso continua sendo decidido por RLS), então o servidor já renderiza a tela no ambiente certo.
 * `?env=` na URL tem prioridade, para links compartilhados abrirem no ambiente do link.
 */
export async function readSelection(): Promise<{ selectedId: string | null; recent: string[] }> {
  const jar = await cookies();
  return { selectedId: jar.get(ENV_COOKIE)?.value ?? null, recent: parseRecent(jar.get(RECENT_COOKIE)?.value) };
}

export { resolveEnvironmentId } from "./selection-shared";

const hostOf = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

/** Dados do seletor (sem nada de credencial). */
export function toOptions(
  envs: EnvironmentSummary[],
  status: Map<string, EnvironmentOption["status"]>,
  /** Workspaces em que o usuário é owner/admin (pode editar os ambientes deles). */
  manageable: Set<string> = new Set(),
): EnvironmentOption[] {
  return envs.map((e) => ({
    id: e.id,
    name: e.name,
    host: hostOf(e.base_url),
    workspace: e.workspace_name ?? null,
    workspaceId: e.workspace_id ?? null,
    canManage: Boolean(e.workspace_id && manageable.has(e.workspace_id)),
    kind: e.environment_kind,
    authType: e.auth_type,
    active: e.is_active,
    hasCredentials: e.has_credentials || e.auth_type === "none",
    portal: hasPortalAccess(e),
    status: status.get(e.id) ?? null,
  }));
}
