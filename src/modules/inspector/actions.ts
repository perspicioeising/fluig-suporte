"use server";

import * as z from "zod";
import { getRunnableEnvironment, loadPortalCredentials } from "@/modules/environments/runtime";
import { portalGetMany } from "@/modules/environments/portal-session";
import { audit } from "@/lib/security/audit";
import { hitRateLimit, rateLimitMessage } from "@/lib/security/rate-limit";
import { buildRequestReport, fluigErrorMessage, type RequestReport } from "./request";
import { datasetSearchPath, DatasetQuerySchema, parseDatasetResult, type DatasetResult } from "./dataset";

type Failure = { ok: false; error: string };

/** Valida o usuário do app, o ambiente e carrega as credenciais (só no servidor). */
async function prepare(environmentId: string) {
  const id = z.uuid().safeParse(environmentId);
  if (!id.success) return { ok: false as const, error: "Ambiente inválido." };
  const found = await getRunnableEnvironment(id.data);
  if (!found.ok) return { ok: false as const, error: found.error };
  const rate = await hitRateLimit("inspector", found.ctx.user.id);
  if (!rate.allowed) return { ok: false as const, error: rateLimitMessage(rate.retryAfterSeconds) };
  const loaded = await loadPortalCredentials(found.ctx.env);
  if (!loaded.ok) return { ok: false as const, error: loaded.error };
  return { ok: true as const, env: found.ctx.env, userId: found.ctx.user.id, credentials: loaded.credentials };
}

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

export type DatasetInfo = { id: string; description: string | null; type: string | null; active: boolean };

/** Lista datasets pelo nome (para escolher sem decorar o código). */
export async function searchDatasets(environmentId: string, pattern: string): Promise<{ ok: true; items: DatasetInfo[] } | Failure> {
  const q = z.string().trim().max(100).safeParse(pattern);
  if (!q.success) return { ok: false, error: "Busca inválida." };
  const ctx = await prepare(environmentId);
  if (!ctx.ok) return ctx;
  const res = await portalGetMany(ctx.env, ctx.credentials, [`/dataset/api/v2/datasets?pattern=${encodeURIComponent(q.data)}&pageSize=30`]);
  if (!res.ok) return { ok: false, error: res.error };
  const [r] = res.results;
  if (r.status !== 200) return { ok: false, error: fluigErrorMessage(r.json, r.status) };
  const list = Array.isArray((r.json as { items?: unknown[] })?.items) ? ((r.json as { items: unknown[] }).items as Record<string, unknown>[]) : [];
  return {
    ok: true,
    items: list.map((d) => ({
      id: String(d.datasetId ?? ""),
      description: typeof d.datasetDescription === "string" ? d.datasetDescription : null,
      type: typeof d.type === "string" ? d.type : null,
      active: d.active !== false,
    })).filter((d) => d.id),
  };
}

/** Campos do dataset (estrutura), para sugerir campos e filtros. */
export async function datasetFields(environmentId: string, datasetId: string): Promise<{ ok: true; fields: { name: string; type: string | null }[] } | Failure> {
  const id = z.string().trim().min(1).max(200).regex(/^[\w.$-]+$/).safeParse(datasetId);
  if (!id.success) return { ok: false, error: "Dataset inválido." };
  const ctx = await prepare(environmentId);
  if (!ctx.ok) return ctx;
  const res = await portalGetMany(ctx.env, ctx.credentials, [`/api/public/ecm/dataset/datasetStructure/${encodeURIComponent(id.data)}`]);
  if (!res.ok) return { ok: false, error: res.error };
  const [r] = res.results;
  if (r.status !== 200) return { ok: false, error: fluigErrorMessage(r.json, r.status) };
  const fields = ((r.json as { content?: { fields?: { fieldName?: string; dataType?: string }[] } })?.content?.fields ?? [])
    .map((f) => ({ name: String(f.fieldName ?? ""), type: f.dataType ?? null }))
    .filter((f) => f.name && f.name !== "ID");
  return { ok: true, fields };
}
