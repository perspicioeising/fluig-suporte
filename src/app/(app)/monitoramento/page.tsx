import { Suspense } from "react";
import * as z from "zod";
import type { Metadata } from "next";
import Link from "next/link";
import { listEnvironments } from "@/modules/environments/queries";
import { MonitoringDashboard, MONITORING_TABS } from "@/modules/monitoring/components/monitoring-dashboard";
import { Skeleton } from "@/components/ui/skeleton";
import { EnvironmentsOverview } from "@/modules/monitoring/components/environments-overview";
import { latestSnapshots } from "@/modules/monitoring/queries";

export const metadata: Metadata = { title: "Monitoramento" };

type RawSearchParams = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Entrada da URL é não confiável: valores inválidos são descartados (ambiente cai no primeiro, aba em "geral"). */
const SearchSchema = z.object({
  env: z.uuid().optional().catch(undefined),
  aba: z.enum(MONITORING_TABS).catch("geral"),
});

export default function MonitoringPage({ searchParams }: PageProps<"/monitoramento">) {
  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Monitoramento do ambiente</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted">
          Saúde, recursos, banco, licenças e artefatos do Fluig em um só lugar, com alertas por severidade. As consultas
          são somente leitura e usam o usuário e a senha do ambiente (autenticação Basic) com perfil de administrador.
        </p>
      </div>

      <Suspense fallback={<Skeleton className="h-16 rounded-xl" />}>
        <MonitoringContent searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function MonitoringContent({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const raw = await searchParams;
  const params = SearchSchema.parse({ env: first(raw.env), aba: first(raw.aba) });

  // O relatório e as licenças exigem a sessão do portal: só ambientes com usuário e senha (Basic) servem.
  const environments = (await listEnvironments()).filter((e) => e.is_active && e.has_credentials && e.auth_type === "basic");

  if (environments.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-surface p-8 text-center">
        <p className="font-medium">Nenhum ambiente Basic disponível</p>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted">
          O monitoramento do Fluig não aceita OAuth nem token. Cadastre um ambiente ativo com usuário e senha de
          administrador.
        </p>
        <Link
          href="/configuracoes"
          className="mt-4 inline-flex rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-foreground transition hover:opacity-90"
        >
          Ir para Configurações
        </Link>
      </div>
    );
  }

  const initialEnvId = environments.some((e) => e.id === params.env) ? (params.env as string) : environments[0].id;

  const list = environments.map((e) => ({ id: e.id, name: e.name }));
  const overview = await latestSnapshots(list.map((e) => e.id));
  return (
    <div className="space-y-4">
      <EnvironmentsOverview environments={list} overview={overview} currentId={initialEnvId} />
      {/* key: trocar de ambiente pelo semáforo remonta o painel com o novo ambiente */}
      <MonitoringDashboard key={initialEnvId} environments={list} initialEnvId={initialEnvId} initialTab={params.aba} />
    </div>
  );
}
