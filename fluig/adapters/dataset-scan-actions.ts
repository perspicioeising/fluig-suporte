/**
 * Versão do widget do Fluig para src/modules/inspector/dataset-scan-actions.ts (mesmos nomes e
 * contratos). A varredura, o código e o histórico vêm do Fluig com a sessão do usuário (só
 * administradores: a própria API do Fluig exige); a explicação com IA vai ao Fluig Hubble pelo dsHubble,
 * que oculta segredos antes do modelo e usa a documentação oficial da base do Fluig Hubble.
 */
import type { Source } from "@/modules/assistant/types";
import { datasetItemFrom, type DatasetItem } from "@/modules/inspector/dataset-scan";
import { staticRefs, type DatasetRefKey, type ResolvedRef } from "@/modules/inspector/dataset-docs";
import { fetchDatasetHistory, fetchDatasetRaw, scanCustomDatasets, type DatasetVersion } from "@/modules/inspector/dataset-fetch";
import { callHubble, fluigGet } from "../runtime/fluig";

type Failure = { ok: false; error: string };
export type { DatasetVersion };

export type ScanOutcome =
  | { ok: true; items: DatasetItem[]; durationMs: number; notes: string[]; refs: Partial<Record<DatasetRefKey, ResolvedRef>> }
  | Failure;

export async function scanDatasets(_environmentId: string): Promise<ScanOutcome> {
  void _environmentId;
  const t0 = Date.now();
  const scan = await scanCustomDatasets(fluigGet);
  if (!scan.ok) return scan;
  return { ok: true, items: scan.items, notes: scan.notes, durationMs: Date.now() - t0, refs: staticRefs() };
}

export async function loadDataset(_environmentId: string, datasetId: string): Promise<{ ok: true; item: DatasetItem } | Failure> {
  void _environmentId;
  const one = await fetchDatasetRaw(fluigGet, datasetId);
  if (!one.ok) return one;
  const item = datasetItemFrom(one.raw);
  return item ? { ok: true, item } : { ok: false, error: "Resposta do Fluig sem o dataset." };
}

export function datasetHistory(_environmentId: string, datasetId: string) {
  void _environmentId;
  return fetchDatasetHistory(fluigGet, datasetId);
}

export type ExplainOutcome = { ok: true; text: string; sources: Source[] } | Failure;

/** Código lido aqui (sessão do administrador) e enviado ao Fluig Hubble; lá os segredos são ocultados antes da IA. */
export async function explainDataset(_environmentId: string, datasetId: string): Promise<ExplainOutcome> {
  void _environmentId;
  const one = await fetchDatasetRaw(fluigGet, datasetId);
  if (!one.ok) return one;
  const impl = typeof one.raw.datasetImpl === "string" ? one.raw.datasetImpl : "";
  if (!impl.trim()) return { ok: false, error: "O Fluig não devolveu o código deste dataset." };
  const res = await callHubble<{ text: string; sources: Source[] }>("dataset", {
    datasetId,
    description: typeof one.raw.datasetDescription === "string" ? one.raw.datasetDescription : null,
    code: impl,
    offline: one.raw.serverOffline === true,
    mobileCache: one.raw.mobileCache === true,
  });
  return res.ok ? { ok: true, text: res.data.text, sources: res.data.sources ?? [] } : res;
}
