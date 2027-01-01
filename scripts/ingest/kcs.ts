/**
 * Ingestão da base KCS (artigos do Zendesk Help Center) pela LYNN Data / BigQuery.
 *
 * A importação da Central (central-help.ts) já traz os artigos públicos do Fluig da Central atual.
 * Aqui entram só os que FALTAM, de qualquer help center da base KCS:
 *  - do Fluig, pelo início do título (padrão KCS: "Fluig - ...", "TOTVS Fluig", "Identity", "ECM", "ESB");
 *  - PÚBLICOS (user_segment_id nulo) e publicados (não rascunho);
 *  - que não estão na base do Fluig Hubble (mesmo número de artigo ou mesmo título) e não repetem um
 *    artigo da Central atual (a Central antiga duplica o que migrou).
 * Artigos restritos (internos) ficam de fora até existir visibilidade "interno" na base.
 * Só leitura no BigQuery (scripts/cases/bigquery.ts). Requer CASES_GSA_KEY_FILE.
 */
import { BigQuery } from "../cases/bigquery";
import { getAdminClient } from "./lib/db";
import type { ParsedDocument, ParseResult, SourceDefinition } from "./lib/types";
import { squash } from "./lib/signature";
import { chunkText, cleanName, htmlToText } from "./central-help";

export const KCS_SOURCE_PREFIX = "kcs-";
const KCS_TABLE = "`shd_totvs_monitoriaqa_base_artigos_zendesk_kcs.artigos`";
/** Help center da Central atual (o mesmo da importação da Central). */
const CURRENT_HELP_CENTER = "totvs-help";

type KcsRow = { id: string; h: string; title: string; body: string | null; html_url: string | null; updated: string | null };

/** Título comparável: sem acento, minúsculas, só letras e números. */
export const comparableTitle = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Número do artigo do Zendesk na URL (…/articles/123456-titulo). */
export const articleIdOf = (url: string | null | undefined) => url?.match(/articles\/(\d+)/)?.[1] ?? null;

/**
 * Quais artigos KCS entram: os que não estão na base (número nem título) e, para os de outros help
 * centers, os que não repetem um título da Central atual. Um título igual em dois help centers fica
 * uma vez só, preferindo a Central atual. Pura (testada).
 */
export function selectNewArticles(rows: KcsRow[], existing: { urls: string[]; titles: string[] }): { picked: KcsRow[]; skipped: Record<string, number> } {
  const haveIds = new Set(existing.urls.map(articleIdOf).filter(Boolean));
  const haveTitles = new Set(existing.titles.map(comparableTitle).filter(Boolean));
  const currentTitles = new Set(rows.filter((r) => r.h === CURRENT_HELP_CENTER).map((r) => comparableTitle(r.title)));
  const skipped: Record<string, number> = {};
  const bump = (k: string) => (skipped[k] = (skipped[k] ?? 0) + 1);
  const seen = new Set<string>();
  const ordered = [...rows].sort((a, b) => Number(b.h === CURRENT_HELP_CENTER) - Number(a.h === CURRENT_HELP_CENTER) || (b.updated ?? "").localeCompare(a.updated ?? ""));
  const picked: KcsRow[] = [];
  for (const r of ordered) {
    const t = comparableTitle(r.title);
    if (haveIds.has(r.id) || haveTitles.has(t)) bump("já na base");
    else if (r.h !== CURRENT_HELP_CENTER && currentTitles.has(t)) bump("repete a Central atual");
    else if (seen.has(t)) bump("título repetido entre help centers");
    else if (!r.body?.trim() || !r.html_url) bump("sem corpo ou sem URL");
    else {
      seen.add(t);
      picked.push(r);
    }
  }
  return { picked, skipped };
}

export async function ingestKcs(limit?: number): Promise<ParseResult> {
  const bq = BigQuery.fromEnv();
  const sql =
    "select cast(id as string) id, help_center_subdomain h, title, body, html_url, cast(updated_at as string) updated " +
    `from ${KCS_TABLE} ` +
    "where coalesce(mdmDeleted, false) = false and user_segment_id is null and coalesce(draft, 'false') <> 'true' " +
    "and regexp_contains(lower(title), r'^\\s*(totvs\\s+)?(fluig|identity|ecm|esb)\\b') " +
    "qualify row_number() over (partition by id order by mdmCounterForEntity desc) = 1";
  const est = await bq.estimate(sql);
  console.log(`  KCS: lê ${(est / 1024 ** 2).toFixed(0)} MB no BigQuery.`);
  const rows = await bq.query<KcsRow>(sql, { maxBytes: Math.ceil(est * 1.3) + 50 * 1024 ** 2 });

  // O que a base do Fluig Hubble já tem (qualquer fonte): leitura com o cliente de serviço.
  const db = getAdminClient();
  const urls: string[] = [];
  const titles: string[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("kb_documents").select("url, title").order("id").range(from, from + 999);
    if (error) throw new Error(`Falha ao ler a base: ${error.message}`);
    for (const d of data ?? []) {
      urls.push(d.url as string);
      if (d.title) titles.push(d.title as string);
    }
    if (!data || data.length < 1000) break;
  }

  const { picked, skipped } = selectNewArticles(rows, { urls, titles });
  console.log(`  ${rows.length} artigos públicos do Fluig na base KCS; ${picked.length} novos. Fora: ${Object.entries(skipped).map(([k, n]) => `${n} ${k}`).join("; ") || "nenhum"}.`);

  const warnings: string[] = [];
  const sources: SourceDefinition[] = [];
  const documents: ParsedDocument[] = [];
  for (const a of picked.slice(0, limit ?? picked.length)) {
    const text = htmlToText(a.body ?? "");
    if (!text.trim()) {
      warnings.push(`Artigo ${a.id} ("${a.title}") sem texto após conversão, ignorado.`);
      continue;
    }
    const title = squash(a.title);
    const chunks = chunkText(title, text);
    if (chunks.length === 0) continue;
    const slug = `${KCS_SOURCE_PREFIX}${a.id}`;
    sources.push({ slug, name: `KCS - ${cleanName(a.title)}`.slice(0, 160), kind: "docs", url: a.html_url! });
    documents.push({ sourceSlug: slug, url: a.html_url!, title, chunks });
  }
  console.log(`  ${documents.length} artigos convertidos em ${documents.reduce((n, d) => n + d.chunks.length, 0)} trechos.`);
  return { entries: [], warnings, sources, documents };
}
