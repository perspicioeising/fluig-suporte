export const INSPECTOR_TABS = ["solicitacao", "dataset"] as const;
export type InspectorTab = (typeof INSPECTOR_TABS)[number];
