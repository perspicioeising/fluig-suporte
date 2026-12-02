/**
 * Abas do Monitoramento (valor de ?aba= na URL). Fica fora do componente cliente: constante
 * exportada de um arquivo "use client" chega ao servidor como referência, não como a lista.
 */
export const MONITORING_TABS = ["geral", "linha-do-tempo", "recursos", "banco", "licencas", "artefatos", "resumo", "todos"] as const;
export type MonitoringTab = (typeof MONITORING_TABS)[number];
