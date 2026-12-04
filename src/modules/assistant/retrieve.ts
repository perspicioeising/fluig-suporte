import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { expandQuestionTerms } from "./glossary";
import { semanticSearch, type KbHit } from "./lynn";
import { mergeSources, stripKbHeader } from "./merge-sources";
import type { Source } from "./types";

export type RetrievedSource = Source & { content: string };

const MAX_SOURCES = 10;
const MAX_BOOSTED = 4;
const MAX_CONTENT_CHARS = 4000;

/** Identificadores citados na pergunta: getFooBar, ECMFooService, Service.metodo. */
const IDENTIFIER =
  /\b(?:[a-z]+(?:[A-Z][a-z0-9]*)+|[A-Z][A-Za-z0-9]*(?:Service|Dto)|[A-Za-z]+\.[a-z][A-Za-z0-9]+)\b/g;

type Row = {
  id: string;
  content: string;
  metadata: Record<string, unknown> | null;
  catalog_entry_id: string | null;
  url: string;
  title: string | null;
  /** Resultado da busca semântica: o título vem do documento, não da 1ª linha do trecho. */
  semantic?: boolean;
};

function sourceFrom(row: Row, index: number): RetrievedSource {
  const meta = row.metadata ?? {};
  const kind = typeof meta.kind === "string" ? meta.kind : "docs";
  const headings = Array.isArray(meta.heading_path) ? (meta.heading_path as string[]) : [];

  // Para entradas do catálogo a 1ª linha é "MÉTODO caminho" ou o nome; para texto conceitual, o título + seção.
  const firstLine = row.content.split("\n", 1)[0]?.trim() ?? "";
  const title = row.semantic
    ? row.title || "Documentação"
    : row.catalog_entry_id
      ? firstLine || (row.title ?? "Catálogo")
      : [row.title, headings.at(-1)].filter(Boolean).join(" › ") || "Documentação";

  const content = row.content.slice(0, MAX_CONTENT_CHARS);
  return {
    index,
    title: title.slice(0, 160),
    url: row.url,
    kind,
    entryId: row.catalog_entry_id,
    snippet: content.replace(/\s+/g, " ").slice(0, 220),
    content,
  };
}

/**
 * Recupera os trechos mais relevantes da documentação oficial.
 *  1. Busca por texto completo (Postgres) com a pergunta.
 *  2. Reforço por identificadores citados (nome exato de método/serviço no catálogo).
 */
export async function retrieveSources(
  supabase: SupabaseClient,
  question: string,
  previousQuestion?: string,
): Promise<RetrievedSource[]> {
  // Perguntas curtas costumam ser continuações ("e o retorno?"): inclui a anterior.
  const query = question.length < 60 && previousQuestion ? `${previousQuestion} ${question}` : question;

  // Busca semântica no LYNN em paralelo (vazia se não estiver configurada ou falhar).
  const semanticPromise = semanticSearch(query);

  const rows = new Map<string, Row>();
  const boostedIds: string[] = [];

  // 2. Identificadores -> entradas do catálogo -> seus trechos
  const identifiers = [...new Set(query.match(IDENTIFIER) ?? [])].slice(0, 5);
  const englishTerms = expandQuestionTerms(query);
  {
    const filters = identifiers
      .map((id) => id.replace(/[^A-Za-z0-9.]/g, ""))
      .filter(Boolean)
      .map((id) => `name.ilike.%${id}%`)
      .join(",");

    const ids: string[] = [];
    if (filters) {
      const { data: entries } = await supabase
        .from("catalog_entries")
        .select("id")
        .or(filters)
        .limit(MAX_BOOSTED + 4);
      ids.push(...(entries ?? []).map((e) => e.id as string));
    }

    // Pergunta em português -> termos em inglês do catálogo (todos devem aparecer no nome/caminho/resumo)
    if (englishTerms.length > 0) {
      // Qualificadores como "active" raramente aparecem no nome: se nada casa com todos os
      // termos, relaxa descartando os últimos até achar entradas.
      for (let n = englishTerms.length; n >= 1; n--) {
        let q = supabase
          .from("catalog_entries")
          .select("id, name, path, kind")
          .in("kind", ["rest_new", "rest_old"])
          .limit(80);
        for (const term of englishTerms.slice(0, n)) {
          q = q.or(`name.ilike.%${term}%,path.ilike.%${term}%,summary.ilike.%${term}%`);
        }
        const { data: entries } = await q;
        if (entries?.length) {
          // Ordena pelos candidatos que mais termos têm no nome/caminho; rest_new vence empates.
          const score = (e: { name: string; path: string | null }) => {
            const text = `${e.name} ${e.path ?? ""}`.toLowerCase();
            return englishTerms.filter((t) => text.includes(t)).length;
          };
          const top = [...entries]
            .sort((a, b) => score(b) - score(a) || String(a.kind).localeCompare(String(b.kind)))
            .slice(0, MAX_BOOSTED);
          ids.push(...top.map((e) => e.id as string));
          break;
        }
      }
    }

    {
      if (ids.length > 0) {
        const { data } = await supabase
          .from("kb_chunks")
          .select("id, content, metadata, catalog_entry_id, kb_documents(url, title)")
          .in("catalog_entry_id", [...new Set(ids)])
          .limit(MAX_BOOSTED + 2);

        for (const r of (data ?? []) as unknown as (Omit<Row, "url" | "title"> & {
          kb_documents: { url: string; title: string | null } | null;
        })[]) {
          if (!r.kb_documents) continue;
          rows.set(r.id, { ...r, url: r.kb_documents.url, title: r.kb_documents.title });
          boostedIds.push(r.id);
        }
      }
    }
  }

  // 1. Texto completo
  const { data: found, error } = await supabase.rpc("search_kb_chunks", {
    query_text: englishTerms.length ? `${query} ${englishTerms.join(" ")}` : query,
    match_count: MAX_SOURCES,
  });
  if (error) {
    if (error.code === "PGRST202" || /search_kb_chunks/.test(error.message)) {
      throw new Error("A busca na base de conhecimento ainda não foi instalada (execute a migration 0006).");
    }
    throw new Error("Falha ao consultar a base de conhecimento.");
  }

  for (const r of (found ?? []) as {
    chunk_id: string;
    content: string;
    metadata: Record<string, unknown> | null;
    catalog_entry_id: string | null;
    source_url: string;
    source_title: string | null;
  }[]) {
    if (rows.has(r.chunk_id)) continue;
    rows.set(r.chunk_id, {
      id: r.chunk_id,
      content: r.content,
      metadata: r.metadata,
      catalog_entry_id: r.catalog_entry_id,
      url: r.source_url,
      title: r.source_title,
    });
  }

  const semanticRows = await semanticToRows(supabase, await semanticPromise);

  // Reforçados primeiro; depois palavra-chave (ordem do RPC) alternada com a busca semântica.
  const ordered = mergeSources({
    boosted: boostedIds.map((id) => rows.get(id)!),
    keyword: [...rows.values()].filter((r) => !boostedIds.includes(r.id)),
    semantic: semanticRows,
    max: MAX_SOURCES,
  });

  return ordered.map((row, i) => sourceFrom(row, i + 1));
}

/**
 * Converte os resultados do LYNN em trechos da base local: o documento (URL oficial, título e
 * vínculo com o catálogo) vem do Supabase; o texto é o trecho que o LYNN achou relevante.
 * Documento que não existe mais localmente é descartado.
 */
async function semanticToRows(supabase: SupabaseClient, hits: KbHit[]): Promise<Row[]> {
  if (hits.length === 0) return [];
  const ids = [...new Set(hits.map((h) => h.documentId))];
  try {
    const [{ data: docs }, { data: firsts }] = await Promise.all([
      supabase.from("kb_documents").select("id, url, title").in("id", ids),
      supabase.from("kb_chunks").select("document_id, catalog_entry_id, metadata").in("document_id", ids).eq("chunk_index", 0),
    ]);
    const docById = new Map(((docs ?? []) as { id: string; url: string; title: string | null }[]).map((d) => [d.id, d]));
    const firstById = new Map(
      ((firsts ?? []) as { document_id: string; catalog_entry_id: string | null; metadata: Record<string, unknown> | null }[]).map((c) => [
        c.document_id,
        c,
      ]),
    );
    return hits.flatMap((hit, i) => {
      const doc = docById.get(hit.documentId);
      if (!doc) return [];
      const first = firstById.get(hit.documentId);
      const content = stripKbHeader(hit.text);
      if (!content) return [];
      return [
        {
          id: `lynn:${hit.documentId}:${i}`,
          content,
          metadata: first?.metadata ?? null,
          catalog_entry_id: first?.catalog_entry_id ?? null,
          url: doc.url,
          title: doc.title,
          semantic: true,
        },
      ];
    });
  } catch {
    return [];
  }
}
