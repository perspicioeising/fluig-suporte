/** Constantes e tipos seguros para uso no navegador e no servidor. */

export const AUTH_TYPES = ["none", "basic", "bearer", "header", "oauth1"] as const;
export type AuthType = (typeof AUTH_TYPES)[number];

export const AUTH_LABELS: Record<AuthType, string> = {
  none: "Sem autenticação",
  basic: "Basic (usuário e senha)",
  bearer: "Bearer token",
  header: "Header personalizado",
  oauth1: "OAuth 1.0a",
};

/** Classificação do ambiente: de cliente ou de teste do time TOTVS (migration 0029). */
export const ENVIRONMENT_KINDS = ["cliente", "teste"] as const;
export type EnvironmentKind = (typeof ENVIRONMENT_KINDS)[number];
export const DEFAULT_ENVIRONMENT_KIND: EnvironmentKind = "teste";
export const ENVIRONMENT_KIND_LABELS: Record<EnvironmentKind, string> = { cliente: "Cliente", teste: "Teste TOTVS" };

export type EnvFormState =
  | { ok?: boolean; message?: string; errors?: Record<string, string[] | undefined> }
  | undefined;

export type EnvironmentSummary = {
  id: string;
  /** Cliente (workspace) dono do ambiente. */
  workspace_id?: string;
  workspace_name?: string | null;
  name: string;
  base_url: string;
  auth_type: AuthType;
  has_credentials: boolean;
  is_active: boolean;
  allow_write_methods: boolean;
  /** Usuário e senha do portal guardados à parte (migration 0014). Ausente sem a migration. */
  has_portal_credentials?: boolean;
  /** Intervalo da coleta agendada do Monitoramento, em minutos (migration 0013). */
  monitoring_interval_minutes?: number;
  /** Cliente ou teste do time TOTVS (migration 0029). Ausente sem a migration. */
  environment_kind?: EnvironmentKind;
};

/**
 * O ambiente consegue abrir a sessão do portal (Monitoramento, DevTools, SOAP com usuário e senha)?
 * Basic usa as próprias credenciais; os demais tipos, as credenciais do portal guardadas à parte.
 */
export function hasPortalAccess(e: Pick<EnvironmentSummary, "auth_type" | "has_credentials" | "has_portal_credentials">): boolean {
  return (e.auth_type === "basic" && e.has_credentials) || !!e.has_portal_credentials;
}
