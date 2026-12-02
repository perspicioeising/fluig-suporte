/**
 * Traduz para português do Brasil os resumos, descrições e descrições de parâmetros do catálogo que a
 * documentação oficial publica em inglês (REST novo, REST antigo e SDK). O original não é alterado;
 * a tradução vai para as colunas *_pt (migration 20261202000011) e a tela mostra "Tradução automática".
 *
 * Idempotente: só traduz o que ainda não tem tradução ou cujo original mudou (translation_hash).
 * Textos que já estão em português são copiados sem chamar o modelo.
 *
 * Uso: npm run ingest -- --source=translate [--limit=N] [--dry-run]
 */
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  LynnError,
  buildLynnContent,
  fetchTransport,
  readLynnConfig,
  runLynnAgent,
  type LynnConfig,
} from "../../src/modules/assistant/lynn-core";

/** Lotes moderados: o agente responde de uma vez e o plano de desenvolvimento limita a 20 req/min. */
const BATCH = 25;
/** Pausa entre lotes para ficar abaixo de 20 requisições por minuto. */
const PAUSE_MS = 3500;
const PAGE = 1000;

const hash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 16);

/** Heurística simples: palavras e terminações frequentes do português. */
export function looksPortuguese(text: string): boolean {
  const t = ` ${text.toLowerCase()} `;
  const pt = (t.match(/ (de|do|da|dos|das|para|uma?|os|as|que|não|com|pelo|pela|são|é) |ção|ções|ário|ões /g) ?? []).length;
  const en = (t.match(/ (the|of|to|and|a|an|is|for|with|this|that|returns?|gets?|creates?|by) /g) ?? []).length;
  return pt > en;
}

type Item = { id: string; text: string };

const SYSTEM = `Você traduz documentação técnica da plataforma TOTVS Fluig do inglês para o português do Brasil.
Regras:
- Tradução fiel e direta, sem acrescentar nem omitir informação. Tom técnico e objetivo.
- NÃO traduza: nomes de classes, métodos, campos, parâmetros, endpoints, caminhos, JSON, valores entre aspas, siglas (REST, SOAP, ECM, BPM, WCM, ID) e código.
- Mantenha quebras de linha e marcações.
- Se o texto já estiver em português, devolva igual.
Responda SOMENTE com um JSON: {"t":[{"id":"...","pt":"..."}]} com todos os ids recebidos.`;

async function translateBatch(config: LynnConfig, items: Item[]): Promise<Map<string, string>> {
  const payload = JSON.stringify(items.map((i) => ({ id: i.id, en: i.text.slice(0, 4000) })));
  const { text } = await runLynnAgent(config, fetchTransport, {
    content: buildLynnContent({ system: SYSTEM, turns: [{ role: "user", content: `Traduza o campo "en" de cada item:\n${payload}` }] }),
    timeoutMs: 120_000,
  });
  const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  const parsed = JSON.parse(json) as { t: { id: string; pt: string }[] };
  return new Map(parsed.t.filter((x) => x && typeof x.pt === "string" && x.pt.trim()).map((x) => [x.id, x.pt.trim()]));
}

async function fetchAll<T>(query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1);
    if (error) throw new Error(`Falha ao ler o catálogo: ${JSON.stringify(error)}`);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

export async function translateCatalog(db: SupabaseClient | null, options: { limit?: number; dryRun: boolean }) {
  const reader = db ?? (await import("./lib/db")).getAdminClient();

  const probe = await reader.from("catalog_entries").select("summary_pt").limit(1);
  if (probe.error) throw new Error("Aplique a migration 20261202000011_catalog_translations.sql antes de traduzir.");

  type EntryRow = { id: string; kind: string; summary: string | null; description: string | null; translation_hash: string | null };
  type ParamRow = { id: string; description: string | null; translation_hash: string | null };

  const entries = await fetchAll<EntryRow>((a, b) =>
    reader.from("catalog_entries").select("id, kind, summary, description, translation_hash").in("kind", ["rest_new", "rest_old", "sdk"]).range(a, b),
  );
  const entryIds = new Set(entries.map((e) => e.id));
  const params = (
    await fetchAll<ParamRow & { entry_id: string }>((a, b) =>
      reader.from("catalog_parameters").select("id, entry_id, description, translation_hash").not("description", "is", null).range(a, b),
    )
  ).filter((p) => entryIds.has(p.entry_id));

  // Itens a traduzir: summary e description por entrada, description por parâmetro.
  const pendingEntries = entries.filter((e) => {
    const src = `${e.summary ?? ""}\n${e.description ?? ""}`;
    return src.trim() && e.translation_hash !== hash(src);
  });
  const pendingParams = params.filter((p) => p.description && p.translation_hash !== hash(p.description));

  const texts: Item[] = [];
  for (const e of pendingEntries) {
    if (e.summary) texts.push({ id: `es:${e.id}`, text: e.summary });
    if (e.description && e.description !== e.summary) texts.push({ id: `ed:${e.id}`, text: e.description });
  }
  for (const p of pendingParams) texts.push({ id: `p:${p.id}`, text: p.description! });

  // Já em português (ou só identificador): copia sem chamar o modelo.
  const direct = new Map<string, string>();
  const toModel: Item[] = [];
  for (const t of texts) {
    if (looksPortuguese(t.text) || !/[a-z]{3,}\s+[a-z]{3,}/i.test(t.text)) direct.set(t.id, t.text);
    else toModel.push(t);
  }
  const limited = options.limit ? toModel.slice(0, options.limit) : toModel;
  console.log(`Entradas pendentes: ${pendingEntries.length}, parâmetros pendentes: ${pendingParams.length}.`);
  console.log(`Textos: ${texts.length} (${direct.size} já em português, ${limited.length} para traduzir agora).`);
  if (options.dryRun) return;
  const cfg = readLynnConfig();
  if (!cfg.ok) throw new Error(cfg.error);

  const translated = new Map(direct);
  for (let i = 0; i < limited.length; i += BATCH) {
    const batch = limited.slice(i, i + BATCH);
    try {
      for (const [k, v] of await translateBatch(cfg.config, batch)) translated.set(k, v);
      console.log(`  traduzidos ${Math.min(i + BATCH, limited.length)}/${limited.length}`);
    } catch (e) {
      // Nunca imprime a chave: só o tipo do erro e o status.
      const detail = e instanceof LynnError ? `${e.kind}${e.status ? ` HTTP ${e.status}` : ""}` : String((e as Error).message).slice(0, 200);
      console.log(`  lote ${i / BATCH + 1} falhou: ${detail}`);
      if (e instanceof LynnError && (e.kind === "auth" || e.kind === "forbidden" || e.kind === "not-found")) break;
    }
    if (i + BATCH < limited.length) await new Promise((r) => setTimeout(r, PAUSE_MS));
  }

  // Grava: uma entrada só ganha o hash quando todos os seus textos foram traduzidos.
  let savedEntries = 0;
  for (const e of pendingEntries) {
    const s = e.summary ? translated.get(`es:${e.id}`) : null;
    const d = e.description && e.description !== e.summary ? translated.get(`ed:${e.id}`) : e.description ? s : null;
    if ((e.summary && !s) || (e.description && !d)) continue;
    const { error } = await reader
      .from("catalog_entries")
      .update({ summary_pt: s ?? null, description_pt: d ?? null, translation_hash: hash(`${e.summary ?? ""}\n${e.description ?? ""}`) })
      .eq("id", e.id);
    if (!error) savedEntries++;
  }
  let savedParams = 0;
  for (const p of pendingParams) {
    const pt = translated.get(`p:${p.id}`);
    if (!pt) continue;
    const { error } = await reader.from("catalog_parameters").update({ description_pt: pt, translation_hash: hash(p.description!) }).eq("id", p.id);
    if (!error) savedParams++;
  }
  console.log(`Gravado: ${savedEntries} entradas e ${savedParams} parâmetros.`);
}
