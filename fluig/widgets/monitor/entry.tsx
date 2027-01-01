/**
 * Widget "Fluig Hubble · Monitoramento" do Fluig: só o painel do Monitoramento do Fluig Hubble (o mesmo da aba
 * do widget hubble_app), para páginas como a home. Na home todos os usuários passam: quem não é
 * administrador não vê nada (o widget não aparece), em vez do aviso de acesso restrito.
 */
import { MonitoringDashboard } from "@/modules/monitoring/components/monitoring-dashboard";
import { WIDGET_ENVIRONMENT_ID } from "../../adapters/environment-context";
import { isFluigAdmin } from "../../runtime/fluig";
import { mountInShadow } from "../../runtime/mount";
import { WidgetFrame } from "../../runtime/frame";

export function mount(host: HTMLElement) {
  if (!isFluigAdmin()) {
    // O Fluig envolve o widget num bloco da página: esconde o bloco inteiro.
    (host.closest(".wcm-widget-class, .widget-content, [id^='HubbleMonitor_']") as HTMLElement | null)?.style.setProperty("display", "none");
    host.style.display = "none";
    return null;
  }
  const here = location.host;
  return mountInShadow(
    host,
    <WidgetFrame title="Monitoramento" subtitle="Saúde deste Fluig, coletada pelo Fluig Hubble (somente leitura)">
      <MonitoringDashboard environments={[{ id: WIDGET_ENVIRONMENT_ID, name: here }]} initialEnvId={WIDGET_ENVIRONMENT_ID} initialTab="geral" urlSync={false} />
    </WidgetFrame>,
  );
}
