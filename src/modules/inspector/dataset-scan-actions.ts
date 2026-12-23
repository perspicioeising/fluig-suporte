"use server";

import * as z from "zod";
import { portalGetMany } from "@/modules/environments/portal-session";
import { audit } from "@/lib/security/audit";
import { hitRateLimit, rateLimitMessage } from "@/lib/security/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { lynnConfigError } from "@/modules/assistant/lynn";
import type { Source } from "@/modules/assistant/types";
import { prepareInspector } from "./context";
import { datasetItemFrom, type DatasetItem } from "./dataset-scan";
import type { DatasetRefKey, ResolvedRef } from "./dataset-docs";
import { explainDatasetCode, publicRefs, resolveDatasetRefs } from "./dataset-explain-server";
import { fetchDatasetHistory, fetchDatasetRaw, scanCustomDatasets, type DatasetVersion, type FluigGet } from "./dataset-fetch";

type Failure = { ok: false; error: string };
type Ready = Extract<Awaited<ReturnType<typeof prepareInspector>>, { ok: true }>;

/** GETs com a sessão do portal no servidor (o mesmo contrato do fetch do widget no Fluig). */
const portalGet =
  (ctx: Ready): FluigGet =>
  async (paths) => {
    const res = await portalGetMany(ctx.env, ctx.credentials, paths);
    return res.ok ? res.results.map((r) => ({ status: r.status, json: r.json })) : { error: res.error };
  };

export type ScanOutcome =
  | {
      ok: true;
      items: DatasetItem[];
      durationMs: number;
      notes: string[];
      /** Artigos oficiais ligados aos fatos e alertas (ver dataset-docs.ts). */
      refs: Partial<Record<DatasetRefKey, ResolvedRef>>;
    }
  | Failure;

/**
 * Varre os datasets customizados do ambiente com o código (somente leitura). O código é analisado
 * aqui e vai para a tela com os segredos mascarados.
 */
export async function scanDatasets(environmentId: string): Promise<ScanOutcome> {
  const ctx = await prepareInspector(environmentId);
  if (!ctx.ok) return ctx;
  void audit({ workspaceId: ctx.env.workspace_id, userId: ctx.userId, environmentId: ctx.env.id, action: "inspector.dataset.scan", detail: {} });
  const t0 = Date.now();
  const scan = await scanCustomDatasets(portalGet(ctx));
  if (!scan.ok) return scan;
  return { ok: true, items: scan.items, notes: scan.notes, durationMs: Date.now() - t0, refs: publicRefs(await resolveDatasetRefs(await createClient())) };
}

const DatasetIdSchema = z.string().trim().min(1).max(200).regex(/^[\w.$-]+$/);

/** Um dataset com o código (para os que não vieram na varredura ou para atualizar). */
export async function loadDataset(environmentId: string, datasetId: string): Promise<{ ok: true; item: DatasetItem } | Failure> {
  const id = DatasetIdSchema.safeParse(datasetId);
  if (!id.success) return { ok: false, error: "Dataset inválido." };
  const ctx = await prepareInspector(environmentId);
  if (!ctx.ok) return ctx;
  const one = await fetchDatasetRaw(portalGet(ctx), id.data);
  if (!one.ok) return one;
  const item = datasetItemFrom(one.raw);
  return item ? { ok: true, item } : { ok: false, error: "Resposta do Fluig sem o dataset." };
}

export type { DatasetVersion };

/** Versões publicadas do dataset (quem alterou e quando). */
export async function datasetHistory(environmentId: string, datasetId: string): Promise<{ ok: true; versions: DatasetVersion[] } | Failure> {
  const id = DatasetIdSchema.safeParse(datasetId);
  if (!id.success) return { ok: false, error: "Dataset inválido." };
  const ctx = await prepareInspector(environmentId);
  if (!ctx.ok) return ctx;
  return fetchDatasetHistory(portalGet(ctx), id.data);
}

export type ExplainOutcome = { ok: true; text: string; sources: Source[] } | Failure;

/** Explicação do dataset com IA, a partir do código (segredos ocultados) e da análise por regra. */
export async function explainDataset(environmentId: string, datasetId: string): Promise<ExplainOutcome> {
  const id = DatasetIdSchema.safeParse(datasetId);
  if (!id.success) return { ok: false, error: "Dataset inválido." };
  const configError = lynnConfigError();
  if (configError) return { ok: false, error: configError };
  const ctx = await prepareInspector(environmentId);
  if (!ctx.ok) return ctx;
  for (const rule of ["datasetAiMinute", "datasetAiDay"] as const) {
    const rate = await hitRateLimit(rule, ctx.userId);
    if (!rate.allowed) return { ok: false, error: rateLimitMessage(rate.retryAfterSeconds) };
  }
  const one = await fetchDatasetRaw(portalGet(ctx), id.data);
  if (!one.ok) return one;
  const impl = typeof one.raw.datasetImpl === "string" ? one.raw.datasetImpl : "";
  void audit({ workspaceId: ctx.env.workspace_id, userId: ctx.userId, environmentId: ctx.env.id, action: "inspector.dataset.explain", detail: { dataset: id.data } });
  return explainDatasetCode(await createClient(), {
    datasetId: id.data,
    description: typeof one.raw.datasetDescription === "string" ? one.raw.datasetDescription : null,
    impl,
    offline: one.raw.serverOffline === true,
    mobileCache: one.raw.mobileCache === true,
  });
}
