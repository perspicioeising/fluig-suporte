/**
 * Widget "Fluig Hubble · Datasets" do Fluig: a mesma tela Datasets do DevTools do Fluig Hubble (inventário,
 * Raio-X com alertas e documentação oficial, código, histórico de versões, explicação com IA e
 * consulta com filtros), lendo o Fluig com a sessão do administrador logado.
 * Empacotado por scripts/build-fluig-widgets.mjs; a cola SuperWidget chama HubbleWidgets.datasets.mount.
 */
import { DatasetsView } from "@/modules/inspector/components/datasets-view";
import { isFluigAdmin } from "../../runtime/fluig";
import { mountInShadow } from "../../runtime/mount";
import { AdminOnly, WidgetFrame } from "../../runtime/frame";

/** Chave das consultas guardadas no sessionStorage (no Fluig Hubble é o id do ambiente). */
const ENVIRONMENT = "fluig-widget";

export function mount(host: HTMLElement) {
  const admin = isFluigAdmin();
  return mountInShadow(
    host,
    <WidgetFrame title="Datasets" subtitle="Inventário, Raio-X e consulta dos datasets deste Fluig">
      {admin ? <DatasetsView environmentId={ENVIRONMENT} /> : <AdminOnly />}
    </WidgetFrame>,
  );
}
