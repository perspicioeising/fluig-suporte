import { Suspense } from "react";
import * as z from "zod";
import type { Metadata } from "next";
import { connection } from "next/server";
import { hasPortalAccess } from "@/modules/environments/constants";
import { listEnvironments } from "@/modules/environments/queries";
import { readSelection, resolveEnvironmentId } from "@/modules/environments/selection";
import { EnvironmentRequirement } from "@/modules/environments/components/current-environment";
import { MonitoringDashboard } from "@/modules/monitoring/components/monitoring-dashboard";
import { MONITORING_TABS } from "@/modules/monitoring/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { EnvironmentsOverview } from "@/modules/monitoring/components/environments-overview";
import { latestSnapshots } from "@/modules/monitoring/queries";

export const metadata: Metadata = { title: "Monitoramento" };

type RawSearchParams = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Entrada da URL é não confiável: valores inválidos são descartados (ambiente cai no do cabeçalho, aba em "geral"). */
const SearchSchema = z.object({
  env: z.uuid().optional().catch(undefined),
  aba: z.enum(MONITORING_TABS).catch("geral"),
});

const hostOf = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

/** Última coleta de cada ambiente e a hora de referência para "há N min" (fora do render). */
async function loadOverview(ids: string[]) {
  const overview = await latestSnapshots(ids);
  return { overview, now: Date.now() };
}

export default function MonitoringPage({ searchParams }: PageProps<"/monitoramento">) {
  return (
    <section className="space-y-6">
      <Suspense fallback={<Skeleton className="h-16 rounded-xl" />}>
        <MonitoringContent searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function MonitoringContent({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  await connection();
  const raw = await searchParams;
  const params = SearchSchema.parse({ env: first(raw.env), aba: first(raw.aba) });
  const [all, selection] = await Promise.all([listEnvironments(), readSelection()]);

  // O relatório e as licenças exigem a sessão do portal: Basic ou ambientes com o acesso ao portal cadastrado.
  const environments = all.filter((e) => e.is_active && hasPortalAccess(e));
  const list = environments.map((e) => ({ id: e.id, name: e.name, host: hostOf(e.base_url), client: e.workspace_name ?? null }));
  const { overview, now } = await loadOverview(list.map((e) => e.id));

  if (environments.length === 0) {
    return (
      <EnvironmentRequirement title="Nenhum ambiente com acesso ao portal">
        O monitoramento do Fluig usa a sessão do portal. Cadastre um ambiente Basic ou, num ambiente OAuth, o acesso ao portal (usuário e
        senha de administrador) em Ambientes › Credenciais.
      </EnvironmentRequirement>
    );
  }

  // Ambiente escolhido no cabeçalho (ou no link) que não serve para o Monitoramento: avisa e mostra os que servem.
  const wanted = params.env ?? selection.selectedId;
  const wantedEnv = wanted ? all.find((e) => e.id === wanted) : undefined;
  if (wantedEnv && !environments.some((e) => e.id === wantedEnv.id)) {
    return (
      <div className="space-y-6">
        <EnvironmentRequirement title={`"${wantedEnv.name}" não tem acesso ao portal`} envName={wantedEnv.name}>
          {wantedEnv.is_active
            ? "O monitoramento usa a sessão do portal, que OAuth e token não abrem. Em Ambientes › Credenciais, cadastre o acesso ao portal (usuário e senha de administrador) neste ambiente, ou escolha outro abaixo."
            : "Este ambiente está inativo. Ative-o em Ambientes ou escolha outro abaixo."}
        </EnvironmentRequirement>
        <EnvironmentsOverview environments={list} overview={overview} currentId={null} now={now} />
      </div>
    );
  }

  const envId = resolveEnvironmentId(environments, params.env, selection.selectedId) as string;
  return (
    <MonitoringDashboard
      key={envId}
      environments={list}
      initialEnvId={envId}
      initialTab={params.aba}
      overview={<EnvironmentsOverview environments={list} overview={overview} currentId={envId} now={now} />}
    />
  );
}
