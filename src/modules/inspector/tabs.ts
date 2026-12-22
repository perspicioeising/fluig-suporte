export const INSPECTOR_TABS = ["solicitacao", "datasets"] as const;
export type InspectorTab = (typeof INSPECTOR_TABS)[number];

/** Visões antigas da URL (?ver=dataset, ?ver=raio-x) viraram a visão Datasets. */
export function inspectorTabOf(raw: string | null | undefined): InspectorTab | null {
  if (raw === "solicitacao") return "solicitacao";
  if (raw === "datasets" || raw === "dataset" || raw === "raio-x") return "datasets";
  return null;
}

/** Código de dataset aceito na URL (?ds=). */
export const DATASET_ID_RE = /^[\w.$-]{1,200}$/;
