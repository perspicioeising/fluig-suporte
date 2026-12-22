export const INSPECTOR_TABS = ["solicitacao", "dataset", "raio-x"] as const;
export type InspectorTab = (typeof INSPECTOR_TABS)[number];
