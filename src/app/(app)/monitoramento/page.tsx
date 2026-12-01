import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { listEnvironments } from "@/modules/environments/queries";
import { MonitoringDashboard } from "@/modules/monitoring/components/monitoring-dashboard";
import { LoadingState } from "@/components/ui/loading-state";

export const metadata: Metadata = { title: "Monitoramento" };

export default function MonitoringPage() {
  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Monitoramento do ambiente</h1>
        <p className="text-sm text-muted">
          Saúde do Fluig em um só lugar: memória da JVM, disco, logs, pools de conexão, banco e artefatos instalados, com
          alertas por regra. A consulta é somente leitura. O relatório do Fluig só responde com a sessão do portal, então
          o app entra com o <strong>usuário e a senha</strong> do ambiente (autenticação Basic) e precisa de um usuário
          administrador.
        </p>
      </div>

      <Suspense fallback={<LoadingState label="Carregando ambientes..." />}>
        <MonitoringContent />
      </Suspense>
    </section>
  );
}

async function MonitoringContent() {
  // O endpoint exige sessão do portal: só ambientes com usuário e senha (Basic) servem.
  const environments = (await listEnvironments()).filter((e) => e.is_active && e.has_credentials && e.auth_type === "basic");

  if (environments.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border bg-surface p-6 text-sm text-muted">
        Nenhum ambiente ativo com autenticação <strong>Basic</strong> e credenciais cadastradas. O monitoramento do Fluig
          não aceita OAuth nem token.{" "}
        <Link href="/configuracoes" className="text-accent hover:underline">
          Cadastre um ambiente Basic em Configurações
        </Link>
        .
      </p>
    );
  }

  return <MonitoringDashboard environments={environments.map((e) => ({ id: e.id, name: e.name }))} />;
}
