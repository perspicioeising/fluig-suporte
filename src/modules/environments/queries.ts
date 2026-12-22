import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { EnvironmentSummary } from "./constants";

const COLUMNS = "id, workspace_id, name, base_url, auth_type, has_credentials, is_active, allow_write_methods";

type Row = Omit<EnvironmentSummary, "workspace_name"> & { workspace?: { name: string } | { name: string }[] | null };

/**
 * Lista os ambientes visíveis ao usuário (sem nenhum dado de credencial), com o nome do cliente
 * (workspace). Cliente vê só os dele (RLS); analista TOTVS vê todos. Degrada sem a migration 0014.
 * `cache`: o cabeçalho (seletor de ambiente) e a página usam a mesma consulta na requisição.
 */
export const listEnvironments = cache(async function listEnvironments(): Promise<EnvironmentSummary[]> {
  const supabase = await createClient();
  const run = (columns: string) => supabase.from("fluig_environments").select(columns).order("name", { ascending: true });
  let { data, error } = await run(`${COLUMNS}, has_portal_credentials, monitoring_interval_minutes, environment_kind, workspace:workspaces(name)`);
  if (error) ({ data, error } = await run(`${COLUMNS}, has_portal_credentials, monitoring_interval_minutes, workspace:workspaces(name)`));
  if (error) ({ data, error } = await run(`${COLUMNS}, has_portal_credentials, workspace:workspaces(name)`));
  if (error) ({ data, error } = await run(`${COLUMNS}, workspace:workspaces(name)`));
  if (error) ({ data, error } = await run(COLUMNS));
  if (error) throw new Error("Não foi possível listar os ambientes.");
  return ((data ?? []) as unknown as Row[]).map(({ workspace, ...e }) => ({
    ...e,
    workspace_name: (Array.isArray(workspace) ? workspace[0]?.name : workspace?.name) ?? null,
  }));
});
