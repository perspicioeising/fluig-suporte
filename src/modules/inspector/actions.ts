"use server";

import * as z from "zod";
import { portalGetMany } from "@/modules/environments/portal-session";
import { audit } from "@/lib/security/audit";
import { prepareInspector as prepare } from "./context";
import { buildRequestReport, fluigErrorMessage, type RequestReport } from "./request";
import { datasetSearchPath, DatasetQuerySchema, parseDatasetResult, type DatasetResult } from "./dataset";
import { fetchDatasetFields, fetchDatasetList, type DatasetInfo, type FluigGet } from "./dataset-fetch";

type Failure = { ok: false; error: string };

export type RequestOutcome = { ok: true; report: RequestReport; durationMs: number; partial: string[] } | Failure;

/** Solicitação de processo: dados, tarefas, histórico e anexos (somente leitura). */
export async function inspectRequest(environmentId: string, requestNumber: string): Promise<RequestOutcome> {
  const n = z.coerce.number().int().positive().max(2_147_483_647).safeParse(requestNumber);
  if (!n.success) return { ok: false, error: "Informe o número da solicitação." };
  const ctx = await prepare(environmentId);
  if (!ctx.ok) return ctx;

  // Acesso a dados do cliente fica registrado (quem, quando, qual solicitação).
  void audit({ workspaceId: ctx.env.workspace_id, userId: ctx.userId, environmentId: ctx.env.id, action: "inspector.request", detail: { request: n.data } });
  const base = `/process-management/api/v2/requests/${n.data}`;
  const t0 = Date.now();
  const res = await portalGetMany(ctx.env, ctx.credentials, [
    `${base}?expand=formFields&expand=currentMovements&expand=requester&expand=deadlineSpecification&expand=formRecord`,
    `${base}/tasks`,
    `${base}/histories`,
    `${base}/attachments`,
  ]);
  if (!res.ok) return { ok: false, error: res.error };
  const [request, tasks, histories, attachments] = res.results;
  if (request.status !== 200 || request.json === undefined) {
    return { ok: false, error: request.status === 404 ? `Solicitação ${n.data} não encontrada neste ambiente.` : fluigErrorMessage(request.json, request.status) };
  }
  const partial: string[] = [];
  const pick = (r: (typeof res.results)[number], label: string) => {
    if (r.status === 200) return r.json;
    partial.push(`${label}: ${fluigErrorMessage(r.json, r.status)}`);
    return undefined;
  };
  const report = buildRequestReport({
    request: request.json,
    tasks: pick(tasks, "Tarefas"),
    histories: pick(histories, "Histórico"),
    attachments: pick(attachments, "Anexos"),
  });
  return { ok: true, report, durationMs: Date.now() - t0, partial };
}

export type DatasetOutcome = { ok: true; result: DatasetResult; durationMs: number; path: string } | Failure;

/** Consulta um dataset com campos, filtros e ordenação, com a sessão do portal. */
export async function runDataset(input: unknown): Promise<DatasetOutcome> {
  const parsed = DatasetQuerySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Consulta inválida." };
  const { environmentId, ...query } = parsed.data;
  const ctx = await prepare(environmentId);
  if (!ctx.ok) return ctx;
  const path = datasetSearchPath(query);
  void audit({ workspaceId: ctx.env.workspace_id, userId: ctx.userId, environmentId: ctx.env.id, action: "inspector.dataset", detail: { dataset: query.datasetId } });
  const res = await portalGetMany(ctx.env, ctx.credentials, [path]);
  if (!res.ok) return { ok: false, error: res.error };
  const [r] = res.results;
  if (r.status !== 200) return { ok: false, error: fluigErrorMessage(r.json, r.status) };
  const result = parseDatasetResult(r.json);
  if (!result) return { ok: false, error: "A resposta não tem o formato de dataset esperado." };
  if (result.columns.length === 0 && result.rows.length === 0) {
    return { ok: true, result, durationMs: r.durationMs, path };
  }
  return { ok: true, result, durationMs: r.durationMs, path };
}

export type { DatasetInfo };

/** GETs com a sessão do portal no servidor (mesmo contrato do fetch do widget no Fluig). */
const portalGet =
  (ctx: Extract<Awaited<ReturnType<typeof prepare>>, { ok: true }>): FluigGet =>
  async (paths) => {
    const res = await portalGetMany(ctx.env, ctx.credentials, paths);
    return res.ok ? res.results.map((r) => ({ status: r.status, json: r.json })) : { error: res.error };
  };

/**
 * Todos os datasets do ambiente (só metadados, sem o código): customizados, de formulário e padrão
 * do Fluig. A API ignora "pattern", então a busca por nome é feita na tela.
 */
export async function listDatasets(environmentId: string): Promise<{ ok: true; items: DatasetInfo[] } | Failure> {
  const ctx = await prepare(environmentId);
  if (!ctx.ok) return ctx;
  return fetchDatasetList(portalGet(ctx));
}

/** Campos do dataset (estrutura), para sugerir campos e filtros. */
export async function datasetFields(environmentId: string, datasetId: string): Promise<{ ok: true; fields: { name: string; type: string | null }[] } | Failure> {
  const id = z.string().trim().min(1).max(200).regex(/^[\w.$-]+$/).safeParse(datasetId);
  if (!id.success) return { ok: false, error: "Dataset inválido." };
  const ctx = await prepare(environmentId);
  if (!ctx.ok) return ctx;
  return fetchDatasetFields(portalGet(ctx), id.data);
}
