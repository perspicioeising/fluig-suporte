/**
 * Versão do widget do Fluig para src/modules/inspector/actions.ts (mesmos nomes e contratos): no
 * Fluig Hubble as consultas passam pelo servidor com a sessão do portal; aqui, pelo navegador com a sessão
 * do usuário logado no próprio Fluig. O empacotador (scripts/build-fluig-widgets.mjs) troca o import.
 */
import { datasetSearchPath, DatasetQuerySchema, parseDatasetResult, type DatasetResult } from "@/modules/inspector/dataset";
import { fetchDatasetFields, fetchDatasetList, type DatasetInfo } from "@/modules/inspector/dataset-fetch";
import { fluigErrorMessage } from "@/modules/inspector/request";
import { fluigGet } from "../runtime/fluig";

type Failure = { ok: false; error: string };
export type { DatasetInfo };

export type DatasetOutcome = { ok: true; result: DatasetResult; durationMs: number; path: string } | Failure;

/**
 * Mesma validação da consulta do Fluig Hubble, sem o ambiente: no widget o ambiente é o próprio Fluig (a
 * tela passa um identificador fixo, que não é UUID).
 */
const WidgetDatasetQuerySchema = DatasetQuerySchema.omit({ environmentId: true });

export async function runDataset(input: unknown): Promise<DatasetOutcome> {
  const parsed = WidgetDatasetQuerySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Consulta inválida." };
  const path = datasetSearchPath(parsed.data);
  const t0 = Date.now();
  const res = await fluigGet([path]);
  if ("error" in res) return { ok: false, error: res.error };
  const [r] = res;
  if (r.status !== 200) return { ok: false, error: fluigErrorMessage(r.json, r.status) };
  const result = parseDatasetResult(r.json);
  if (!result) return { ok: false, error: "A resposta não tem o formato de dataset esperado." };
  return { ok: true, result, durationMs: Date.now() - t0, path };
}

export function listDatasets(_environmentId: string) {
  void _environmentId;
  return fetchDatasetList(fluigGet);
}

export function datasetFields(_environmentId: string, datasetId: string) {
  void _environmentId;
  return fetchDatasetFields(fluigGet, datasetId);
}
