import "server-only";
import { connection } from "next/server";
import { hasPortalAccess } from "@/modules/environments/constants";
import { listEnvironments } from "@/modules/environments/queries";
import { readSelection, resolveEnvironmentId } from "@/modules/environments/selection";
import { EnvironmentRequirement } from "@/modules/environments/components/current-environment";
import { Inspector } from "./inspector";
import type { InspectorTab } from "../tabs";

/**
 * Aba DevTools da tela de Análises, no ambiente do cabeçalho. As APIs de processo e dataset exigem a
 * sessão do portal: Basic ou ambiente com o acesso ao portal cadastrado.
 */
export async function InspectorPanel({ env, view, request, dataset }: { env?: string; view: InspectorTab; request?: string; dataset?: string }) {
  await connection();
  const [all, selection] = await Promise.all([listEnvironments(), readSelection()]);
  const environments = all.filter((e) => e.is_active && hasPortalAccess(e));

  const wanted = env ?? selection.selectedId;
  const wantedEnv = wanted ? all.find((e) => e.id === wanted) : undefined;
  if (wantedEnv && !environments.some((e) => e.id === wantedEnv.id)) {
    return (
      <EnvironmentRequirement title={`"${wantedEnv.name}" não tem acesso ao portal`} envName={wantedEnv.name}>
        {wantedEnv.is_active
          ? "O DevTools consulta processos e datasets com a sessão do portal, que OAuth e token não abrem. Cadastre o acesso ao portal (usuário e senha de administrador) neste ambiente em Ambientes › Credenciais, ou troque de ambiente."
          : "Este ambiente está inativo. Ative-o em Ambientes ou troque de ambiente."}
      </EnvironmentRequirement>
    );
  }
  const id = resolveEnvironmentId(environments, env, selection.selectedId);
  const chosen = environments.find((e) => e.id === id);
  if (!chosen) {
    return (
      <EnvironmentRequirement title="Nenhum ambiente com acesso ao portal">
        O DevTools usa a sessão do portal do Fluig. Cadastre um ambiente Basic ou, num ambiente OAuth, o acesso ao portal (usuário e senha
        de administrador).
      </EnvironmentRequirement>
    );
  }
  return <Inspector key={chosen.id} environment={{ id: chosen.id, name: chosen.name }} initialTab={view} initialRequest={request} initialDataset={dataset} />;
}
