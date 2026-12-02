import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { EnvironmentSummary } from "./constants";

const COLUMNS = "id, name, base_url, auth_type, has_credentials, is_active, allow_write_methods";

/**
 * Lista os ambientes visíveis ao usuário (sem nenhum dado de credencial). Degrada sem a migration
 * 0014. `cache`: o cabeçalho (seletor de ambiente) e a página usam a mesma consulta na requisição.
 */
export const listEnvironments = cache(async function listEnvironments(): Promise<EnvironmentSummary[]> {
  const supabase = await createClient();
  const run = (columns: string) => supabase.from("fluig_environments").select(columns).order("name", { ascending: true });
  let { data, error } = await run(`${COLUMNS}, has_portal_credentials`);
  if (error) ({ data, error } = await run(COLUMNS));
  if (error) throw new Error("Não foi possível listar os ambientes.");
  return (data ?? []) as unknown as EnvironmentSummary[];
});
