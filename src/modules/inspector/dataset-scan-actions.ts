"use server";

import * as z from "zod";
import { portalGetMany } from "@/modules/environments/portal-session";
import { audit } from "@/lib/security/audit";
import { hitRateLimit, rateLimitMessage } from "@/lib/security/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { friendlyAiError, generateWithLynn, lynnConfigError } from "@/modules/assistant/lynn";
import { buildContext } from "@/modules/assistant/prompt";
import type { RetrievedSource } from "@/modules/assistant/retrieve";
import { markCitedSources } from "@/modules/assistant/citations";
import type { Source } from "@/modules/assistant/types";
import { redactSecrets } from "@/modules/diagnostics/redact";
import { prepareInspector } from "./context";
import { fluigErrorMessage } from "./request";
import { analyzeDataset, datasetItemFrom, maskCodeSecrets, type DatasetItem } from "./dataset-scan";
import { buildExplainTurn, EXPLAIN_SYSTEM, explainFacts } from "./dataset-explain";
import { DATASET_REFS, refsForDataset, type DatasetRefKey, type ResolvedRef } from "./dataset-docs";

type Failure = { ok: false; error: string };

type RefDoc = ResolvedRef & { documentId: string };
let refsCache: { at: number; docs: Partial<Record<DatasetRefKey, RefDoc>> } | null = null;

/**
 * Artigos oficiais ligados ao Raio-X, achados na base pela URL. Guardados por 10 min (mudam só
 * quando a documentação é reimportada). Artigo que não está na base fica de fora.
 */
async function resolveRefs(): Promise<Partial<Record<DatasetRefKey, RefDoc>>> {
  if (refsCache && Date.now() - refsCache.at < 600_000) return refsCache.docs;
  const supabase = await createClient();
  const urls = Object.values(DATASET_REFS);
  const { data, error } = await supabase.from("kb_documents").select("id, title, url").in("url", urls);
  if (error) return {};
  const byUrl = new Map(((data ?? []) as { id: string; title: string | null; url: string }[]).map((d) => [d.url, d]));
  const docs: Partial<Record<DatasetRefKey, RefDoc>> = {};
  for (const [key, url] of Object.entries(DATASET_REFS) as [DatasetRefKey, string][]) {
    const d = byUrl.get(url);
    if (d) docs[key] = { key, title: d.title ?? url, url: d.url, documentId: d.id };
  }
  refsCache = { at: Date.now(), docs };
  return docs;
}

const publicRefs = (docs: Partial<Record<DatasetRefKey, RefDoc>>): Partial<Record<DatasetRefKey, ResolvedRef>> =>
  Object.fromEntries(Object.entries(docs).map(([k, d]) => [k, { key: d.key, title: d.title, url: d.url }]));

/** Espaço de cada artigo no prompt da explicação: o principal leva mais. */
const REF_CHARS = [6000, 3500, 3500, 2500, 2500, 2000];

/** Datasets por página na varredura com o código (a resposta do Fluig tem teto de 2 MB). */
const PAGE_SIZE = 20;
/** Páginas lidas em paralelo por rodada. */
const PARALLEL = 3;
/** Teto da varredura (1.000 datasets customizados). */
const MAX_PAGES = 50;

const listPath = (page: number, withCode: boolean) =>
  `/dataset/api/v2/datasets?type=CUSTOM&pageSize=${PAGE_SIZE}&page=${page}${withCode ? "&expand=datasetImpl" : ""}`;

type Page = { items: Record<string, unknown>[]; hasNext: boolean };
const pageOf = (json: unknown): Page => {
  const o = (json ?? {}) as { items?: unknown; hasNext?: unknown };
  return { items: Array.isArray(o.items) ? (o.items as Record<string, unknown>[]) : [], hasNext: o.hasNext === true };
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
 * aqui e vai para a tela com os segredos mascarados. Página grande demais (código enorme) é relida
 * sem o código; esses datasets ficam para abrir um a um.
 */
export async function scanDatasets(environmentId: string): Promise<ScanOutcome> {
  const ctx = await prepareInspector(environmentId);
  if (!ctx.ok) return ctx;
  void audit({ workspaceId: ctx.env.workspace_id, userId: ctx.userId, environmentId: ctx.env.id, action: "inspector.dataset.scan", detail: {} });

  const t0 = Date.now();
  const items: DatasetItem[] = [];
  const notes: string[] = [];
  for (let page = 1; page <= MAX_PAGES; page += PARALLEL) {
    const pages = Array.from({ length: Math.min(PARALLEL, MAX_PAGES - page + 1) }, (_, k) => page + k);
    let res = await portalGetMany(ctx.env, ctx.credentials, pages.map((p) => listPath(p, true)));
    let withCode = true;
    if (!res.ok || res.results.some((r) => r.status !== 200)) {
      // Resposta grande demais ou erro pontual: relê só os metadados.
      res = await portalGetMany(ctx.env, ctx.credentials, pages.map((p) => listPath(p, false)));
      withCode = false;
      if (!res.ok) {
        return items.length
          ? { ok: true, items, durationMs: Date.now() - t0, notes: [...notes, `Leitura interrompida: ${res.error}`], refs: publicRefs(await resolveRefs()) }
          : { ok: false, error: res.error };
      }
      const bad = res.results.find((r) => r.status !== 200);
      if (bad) {
        if (items.length === 0) return { ok: false, error: fluigErrorMessage(bad.json, bad.status) };
        notes.push(`Leitura interrompida: ${fluigErrorMessage(bad.json, bad.status)}`);
        break;
      }
    }
    let more = true;
    for (const r of res.results) {
      const p = pageOf(r.json);
      for (const raw of p.items) {
        if (String(raw.type ?? "").toUpperCase() !== "CUSTOM") continue;
        const it = datasetItemFrom(raw, withCode ? undefined : "Código grande demais para a varredura: abra o dataset para carregar.");
        if (it && !items.some((x) => x.id === it.id)) items.push(it);
      }
      if (!p.hasNext || p.items.length === 0) more = false;
    }
    if (!more) break;
    if (page + PARALLEL > MAX_PAGES) notes.push(`Mostrando os primeiros ${items.length} datasets customizados (teto da varredura).`);
  }
  items.sort((a, b) => a.id.localeCompare(b.id));
  return { ok: true, items, durationMs: Date.now() - t0, notes, refs: publicRefs(await resolveRefs()) };
}

const DatasetIdSchema = z.string().trim().min(1).max(200).regex(/^[\w.$-]+$/);

async function fetchOne(ctx: Extract<Awaited<ReturnType<typeof prepareInspector>>, { ok: true }>, datasetId: string): Promise<{ ok: true; raw: Record<string, unknown> } | Failure> {
  const res = await portalGetMany(ctx.env, ctx.credentials, [`/dataset/api/v2/datasets?datasetId=${encodeURIComponent(datasetId)}&expand=datasetImpl`]);
  if (!res.ok) return { ok: false, error: res.error };
  const [r] = res.results;
  if (r.status !== 200) return { ok: false, error: fluigErrorMessage(r.json, r.status) };
  const raw = pageOf(r.json).items.find((x) => String(x.datasetId ?? "").toLowerCase() === datasetId.toLowerCase());
  if (!raw) return { ok: false, error: `Dataset ${datasetId} não encontrado neste ambiente.` };
  return { ok: true, raw };
}

/** Um dataset com o código (para os que não vieram na varredura ou para atualizar). */
export async function loadDataset(environmentId: string, datasetId: string): Promise<{ ok: true; item: DatasetItem } | Failure> {
  const id = DatasetIdSchema.safeParse(datasetId);
  if (!id.success) return { ok: false, error: "Dataset inválido." };
  const ctx = await prepareInspector(environmentId);
  if (!ctx.ok) return ctx;
  const one = await fetchOne(ctx, id.data);
  if (!one.ok) return one;
  const item = datasetItemFrom(one.raw);
  return item ? { ok: true, item } : { ok: false, error: "Resposta do Fluig sem o dataset." };
}

export type DatasetVersion = { version: number; status: string | null; userName: string | null; updateTime: number | null };

/** Versões publicadas do dataset (quem alterou e quando). */
export async function datasetHistory(environmentId: string, datasetId: string): Promise<{ ok: true; versions: DatasetVersion[] } | Failure> {
  const id = DatasetIdSchema.safeParse(datasetId);
  if (!id.success) return { ok: false, error: "Dataset inválido." };
  const ctx = await prepareInspector(environmentId);
  if (!ctx.ok) return ctx;
  const res = await portalGetMany(ctx.env, ctx.credentials, [`/dataset/api/v2/dataset-history?datasetId=${encodeURIComponent(id.data)}&pageSize=50`]);
  if (!res.ok) return { ok: false, error: res.error };
  const [r] = res.results;
  if (r.status !== 200) return { ok: false, error: fluigErrorMessage(r.json, r.status) };
  const versions = pageOf(r.json)
    .items.map((v) => ({
      version: Number(v.version ?? 0),
      status: typeof v.status === "string" ? v.status : null,
      userName: typeof v.userName === "string" ? v.userName : null,
      updateTime: typeof v.updateTime === "number" ? v.updateTime : null,
    }))
    .sort((a, b) => b.version - a.version)
    .slice(0, 20);
  return { ok: true, versions };
}

export type ExplainOutcome = { ok: true; text: string; sources: Source[] } | Failure;

/** Texto dos artigos (na ordem de importância), com espaço maior para o principal. */
async function refSources(keys: DatasetRefKey[]): Promise<RetrievedSource[]> {
  const docs = await resolveRefs();
  const chosen = keys.map((k) => docs[k]).filter((d): d is RefDoc => !!d).slice(0, REF_CHARS.length);
  if (chosen.length === 0) return [];
  const supabase = await createClient();
  const out: RetrievedSource[] = [];
  for (const [i, d] of chosen.entries()) {
    const { data } = await supabase.from("kb_chunks").select("content").eq("document_id", d.documentId).order("chunk_index").limit(40);
    const text = ((data ?? []) as { content: string }[]).map((c) => c.content).join("\n\n").slice(0, REF_CHARS[i]);
    if (!text.trim()) continue;
    out.push({ index: out.length + 1, title: d.title, url: d.url, kind: "docs", entryId: null, snippet: text.slice(0, 200), content: text });
  }
  return out;
}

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
  const one = await fetchOne(ctx, id.data);
  if (!one.ok) return one;
  const impl = typeof one.raw.datasetImpl === "string" ? one.raw.datasetImpl : "";
  if (!impl.trim()) return { ok: false, error: "O Fluig não devolveu o código deste dataset." };
  void audit({ workspaceId: ctx.env.workspace_id, userId: ctx.userId, environmentId: ctx.env.id, action: "inspector.dataset.explain", detail: { dataset: id.data } });

  const analysis = analyzeDataset(impl);
  const code = redactSecrets(maskCodeSecrets(impl)).text;
  const description = typeof one.raw.datasetDescription === "string" ? one.raw.datasetDescription : null;
  // Fontes: os artigos oficiais ligados ao que o código faz e aos alertas (ver dataset-docs.ts).
  let sources: RetrievedSource[] = [];
  try {
    sources = await refSources(refsForDataset(analysis, { offline: one.raw.serverOffline === true, mobileCache: one.raw.mobileCache === true }));
  } catch {
    sources = [];
  }
  const turn = buildExplainTurn({ docs: sources.length ? buildContext(sources) : "", facts: redactSecrets(explainFacts(id.data, description, analysis)).text, code });
  try {
    const text = await generateWithLynn({ system: EXPLAIN_SYSTEM, turns: [{ role: "user", content: turn }], label: "raio-x-dataset", timeoutMs: 120_000 });
    const pub: Source[] = sources.map((s) => ({ index: s.index, title: s.title, url: s.url, kind: s.kind, entryId: s.entryId, snippet: s.snippet }));
    return { ok: true, text, sources: markCitedSources(text, pub) };
  } catch (error) {
    console.error("[raio-x-dataset] falha ao gerar:", error instanceof Error ? error.message : error);
    return { ok: false, error: friendlyAiError(error) };
  }
}
