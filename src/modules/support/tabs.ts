/** Abas da tela de Análises (valor de ?aba= na URL). */
export const ANALYSIS_TABS = ["logs", "config", "diag", "devtools"] as const;
export type AnalysisTab = (typeof ANALYSIS_TABS)[number];
