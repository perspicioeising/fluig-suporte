import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { friendlyAiError, generateWithLynn } from "@/modules/assistant/lynn";
import { buildContext } from "@/modules/assistant/prompt";
import type { RetrievedSource } from "@/modules/assistant/retrieve";
import { markCitedSources } from "@/modules/assistant/citations";
import type { Source } from "@/modules/assistant/types";
import { redactSecrets } from "@/modules/diagnostics/redact";
import { analyzeDataset, maskCodeSecrets } from "./dataset-scan";
import { buildExplainTurn, EXPLAIN_SYSTEM, explainFacts } from "./dataset-explain";
import { DATASET_REFS, refsForDataset, type DatasetRefKey, type ResolvedRef } from "./dataset-docs";

/**
 * Núcleo da explicação de dataset com IA, usado pela tela do Fluig Hubble (server action) e pelo widget do
 * Fluig (/api/widget/v1/dataset-explain). Recebe o código original: a análise por regra precisa dele
 * (ex.: o alerta de credencial); o que vai para a IA é mascarado e com os segredos ocultados.
 */

type Failure = { ok: false; error: string };
export type ExplainResult = { ok: true; text: string; sources: Source[] } | Failure;

type RefDoc = ResolvedRef & { documentId: string };
let refsCache: { at: number; docs: Partial<Record<DatasetRefKey, RefDoc>> } | null = null;

/**
 * Artigos oficiais ligados ao Raio-X, achados na base pela URL. Guardados por 10 min (mudam só
 * quando a documentação é reimportada). Artigo que não está na base fica de fora.
 */
export async function resolveDatasetRefs(supabase: SupabaseClient): Promise<Partial<Record<DatasetRefKey, RefDoc>>> {
  if (refsCache && Date.now() - refsCache.at < 600_000) return refsCache.docs;
  const { data, error } = await supabase.from("kb_documents").select("id, title, url").in("url", Object.values(DATASET_REFS));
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

export const publicRefs = (docs: Partial<Record<DatasetRefKey, RefDoc>>): Partial<Record<DatasetRefKey, ResolvedRef>> =>
  Object.fromEntries(Object.entries(docs).map(([k, d]) => [k, { key: d.key, title: d.title, url: d.url }]));

/** Espaço de cada artigo no prompt da explicação: o principal leva mais. */
const REF_CHARS = [6000, 3500, 3500, 2500, 2500, 2000];

/** Texto dos artigos (na ordem de importância), com espaço maior para o principal. */
async function refSources(supabase: SupabaseClient, keys: DatasetRefKey[]): Promise<RetrievedSource[]> {
  const docs = await resolveDatasetRefs(supabase);
  const chosen = keys.map((k) => docs[k]).filter((d): d is RefDoc => !!d).slice(0, REF_CHARS.length);
  const out: RetrievedSource[] = [];
  for (const [i, d] of chosen.entries()) {
    const { data } = await supabase.from("kb_chunks").select("content").eq("document_id", d.documentId).order("chunk_index").limit(40);
    const text = ((data ?? []) as { content: string }[]).map((c) => c.content).join("\n\n").slice(0, REF_CHARS[i]);
    if (!text.trim()) continue;
    out.push({ index: out.length + 1, title: d.title, url: d.url, kind: "docs", entryId: null, snippet: text.slice(0, 200), content: text });
  }
  return out;
}

export async function explainDatasetCode(
  supabase: SupabaseClient,
  input: { datasetId: string; description: string | null; impl: string; offline?: boolean; mobileCache?: boolean; label?: string },
): Promise<ExplainResult> {
  if (!input.impl.trim()) return { ok: false, error: "O Fluig não devolveu o código deste dataset." };
  const analysis = analyzeDataset(input.impl);
  const code = redactSecrets(maskCodeSecrets(input.impl)).text;
  // Fontes: os artigos oficiais ligados ao que o código faz e aos alertas (ver dataset-docs.ts).
  let sources: RetrievedSource[] = [];
  try {
    sources = await refSources(supabase, refsForDataset(analysis, { offline: input.offline, mobileCache: input.mobileCache }));
  } catch {
    sources = [];
  }
  const turn = buildExplainTurn({
    docs: sources.length ? buildContext(sources) : "",
    facts: redactSecrets(explainFacts(input.datasetId, input.description, analysis)).text,
    code,
  });
  try {
    const text = await generateWithLynn({ system: EXPLAIN_SYSTEM, turns: [{ role: "user", content: turn }], label: input.label ?? "raio-x-dataset", timeoutMs: 120_000 });
    const pub: Source[] = sources.map((s) => ({ index: s.index, title: s.title, url: s.url, kind: s.kind, entryId: s.entryId, snippet: s.snippet }));
    return { ok: true, text, sources: markCitedSources(text, pub) };
  } catch (error) {
    console.error("[raio-x-dataset] falha ao gerar:", error instanceof Error ? error.message : error);
    return { ok: false, error: friendlyAiError(error) };
  }
}
