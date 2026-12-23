/**
 * Widget "Hubble" do Fluig: as telas do Hubble lado a lado, como na web.
 *  - Logs (explorador com busca no arquivo inteiro e nível INFO), Configurações, Diagnóstico e o
 *    assistente do log: a tela de Análises do Hubble (o log é lido só neste navegador);
 *  - Datasets: a mesma tela do DevTools (Raio-X, consulta, histórico e IA);
 *  - Monitoramento: o painel do Hubble, com a coleta feita pelo Hubble (somente leitura).
 * Só administradores. Empacotado por scripts/build-fluig-widgets.mjs.
 */
import { Activity, Database } from "lucide-react";
import { DatasetsView } from "@/modules/inspector/components/datasets-view";
import { MonitoringDashboard } from "@/modules/monitoring/components/monitoring-dashboard";
import { SupportTabs } from "@/modules/support/components/support-tabs";
import { WIDGET_ENVIRONMENT_ID } from "../../adapters/environment-context";
import { currentUserCode, isFluigAdmin } from "../../runtime/fluig";
import { mountInShadow } from "../../runtime/mount";
import { AdminOnly, WidgetFrame } from "../../runtime/frame";

export function mount(host: HTMLElement) {
  const admin = isFluigAdmin();
  const here = location.host;
  return mountInShadow(
    host,
    <WidgetFrame title="Análises" subtitle="Logs, configurações, diagnóstico, datasets e monitoramento deste Fluig">
      {admin ? (
        <SupportTabs
          ownerId={`fluig:${here}:${currentUserCode()}`}
          syncUrl={false}
          extraTabs={[
            { id: "datasets", label: "Datasets", icon: Database, content: <DatasetsView environmentId={WIDGET_ENVIRONMENT_ID} /> },
            {
              id: "monitoramento",
              label: "Monitoramento",
              icon: Activity,
              content: (
                <MonitoringDashboard
                  environments={[{ id: WIDGET_ENVIRONMENT_ID, name: here }]}
                  initialEnvId={WIDGET_ENVIRONMENT_ID}
                  initialTab="geral"
                />
              ),
            },
          ]}
        />
      ) : (
        <AdminOnly />
      )}
    </WidgetFrame>,
  );
}
