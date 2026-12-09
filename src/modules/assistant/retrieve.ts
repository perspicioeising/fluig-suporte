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
/**
 * Quantos chunks adjacentes (antes e depois) buscar para cada doc recuperado.
 * Só para artigos de docs (não catálogo), e só se o chunk não foi recuperado já.
 * Mantém o total de chars abaixo de MAX_CONTENT_CHARS por fonte.
 */
const ADJACENT_WINDOW = 4;
/**
 * Limite de chars para incluir o artigo inteiro quando ele é pequeno.
 * Artigos de referência (Dimensionamento, Portas, Matriz) têm ~8–12 k chars de texto útil.
 * Quando o total de todos os chunks do documento cabe nesse limite, substituímos os chunks
 * avulsos por uma única fonte com o artigo completo.
 */
const FULL_DOC_CHAR_LIMIT = 12_000;

/** Identificadores citados na pergunta: getFooBar, ECMFooService, Service.metodo. */
const IDENTIFIER =
  /\b(?:[a-z]+(?:[A-Z][a-z0-9]*)+|[A-Z][A-Za-z0-9]*(?:Service|Dto)|[A-Za-z]+\.[a-z][A-Za-z0-9]+)\b/g;

type Row = {
  id: string;
  document_id?: string;
  chunk_index?: number;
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
 * Artigos de referência que devem ser incluídos quando a pergunta menciona certos temas.
 * Mapeamento: regex da pergunta (normalizada, sem acentos) → título do documento no banco.
 * Quando a busca textual não os ranqueia alto o suficiente, são injetados diretamente.
 */
const REFERENCE_TRIGGERS: [RegExp, string][] = [
  [/dimension|hardware|servidor|sizing|infraestrutura|vcpu|ram|disco|instala|recurso/, "Modelo de dimensionamento"],
  [/portabilidade|homolog|vers[aã]o.*banco|banco.*vers|mysql.*vers|oracle.*vers|sql.?server.*vers/, "Matriz de Portabilidade"],
  [/porta\b|firewall|endere[cç]|tcp|udp|ftp.*porta|porta.*ftp/, "Portas e endereços"],
  [/checklist.*instal|instal.*checklist|pr[eé]-requisito.*instal/, "Checklist de instalação da plataforma"],
  [/alta disponibilidade|load.?balance|balanceamento/, "Alta disponibilidade e balanceamento de carga"],
];

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * Recupera os trechos mais relevantes da documentação oficial.
 *  1. Busca por texto completo (Postgres) com a pergunta.
 *  2. Reforço por identificadores citados (nome exato de método/serviço no catálogo).
 *  3. Boost por artigos de referência quando a pergunta aciona temas conhecidos.
 */
export async function retrieveSources(
  supabase: SupabaseClient,
  question: string,
  previousQuestion?: string,
): Promise<RetrievedSource[]> {
  // Perguntas curtas costumam ser continuações ("e o retorno?"): inclui a anterior.
  // Limita a query a 400 chars para não corromper o websearch_to_tsquery com textos longos
  // (ex.: pergunta anterior contendo tabelas, e-mails ou logs colados pelo usuário).
  const prevSnippet = previousQuestion ? previousQuestion.slice(0, 200) : undefined;
  const query = question.length < 60 && prevSnippet
    ? `${prevSnippet} ${question}`.slice(0, 400)
    : question.slice(0, 400);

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
          .select("id, document_id, chunk_index, content, metadata, catalog_entry_id, kb_documents(url, title)")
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
    throw new Error(`Falha ao consultar a base de conhecimento (${error.code ?? error.message}).`);
  }

  for (const r of (found ?? []) as {
    chunk_id: string;
    document_id: string;
    content: string;
    metadata: Record<string, unknown> | null;
    catalog_entry_id: string | null;
    source_url: string;
    source_title: string | null;
  }[]) {
    if (rows.has(r.chunk_id)) continue;
    rows.set(r.chunk_id, {
      id: r.chunk_id,
      document_id: r.document_id,
      content: r.content,
      metadata: r.metadata,
      catalog_entry_id: r.catalog_entry_id,
      url: r.source_url,
      title: r.source_title,
    });
  }

  // O RPC não retorna chunk_index; buscamos numa query separada para que o expandAdjacent
  // consiga identificar quais documentos são pequenos e entregar o artigo inteiro.
  {
    const chunkIds = [...rows.keys()].filter((id) => rows.get(id)?.chunk_index == null);
    if (chunkIds.length > 0) {
      const { data: idxData } = await supabase
        .from("kb_chunks")
        .select("id, chunk_index")
        .in("id", chunkIds);
      for (const r of (idxData ?? []) as { id: string; chunk_index: number }[]) {
        const row = rows.get(r.id);
        if (row) row.chunk_index = r.chunk_index;
      }
    }
  }

  const semanticRows = await semanticToRows(supabase, await semanticPromise);

  // 3. Boost por artigos de referência: quando a pergunta aciona um tema conhecido,
  // injeta o primeiro chunk do documento correspondente para que o expandAdjacent
  // possa entregar o artigo inteiro. Só age se o documento ainda não está nos resultados.
  const questionFolded = fold(query);
  const refTitles = REFERENCE_TRIGGERS
    .filter(([re]) => re.test(questionFolded))
    .map(([, title]) => title);

  if (refTitles.length > 0) {
    const alreadyPresentTitles = new Set([...rows.values()].map((r) => r.title ?? ""));
    const missing = refTitles.filter((t) => ![...alreadyPresentTitles].some((p) => p.includes(t)));
    if (missing.length > 0) {
      const { data: refDocs } = await supabase
        .from("kb_documents")
        .select("id, url, title")
        .or(missing.map((t) => `title.ilike.%${t}%`).join(","))
        .limit(missing.length * 2);
      const docIds = (refDocs ?? []).map((d: { id: string }) => d.id);
      if (docIds.length > 0) {
        const { data: refChunks } = await supabase
          .from("kb_chunks")
          .select("id, document_id, chunk_index, content, metadata, catalog_entry_id, kb_documents(url, title)")
          .in("document_id", docIds)
          .eq("chunk_index", 0)
          .limit(docIds.length);
        for (const r of (refChunks ?? []) as unknown as (Omit<Row, "url" | "title"> & { kb_documents: { url: string; title: string | null } | null })[]) {
          if (!r.kb_documents || rows.has(r.id)) continue;
          rows.set(r.id, { ...r, url: r.kb_documents.url, title: r.kb_documents.title });
          boostedIds.push(r.id);
        }
      }
    }
  }

  // Reforçados primeiro; depois palavra-chave (ordem do RPC) alternada com a busca semântica.
  const ordered = mergeSources({
    boosted: boostedIds.map((id) => rows.get(id)!),
    keyword: [...rows.values()].filter((r) => !boostedIds.includes(r.id)),
    semantic: semanticRows,
    max: MAX_SOURCES,
  });

  // Expande cada fonte de docs com chunks adjacentes do mesmo documento, para que seções
  // vizinhas (ex.: tabela na seção seguinte ao texto recuperado) cheguem juntas à IA.
  const expandedRows = await expandAdjacent(supabase, ordered, rows);

  return expandedRows.map((row, i) => sourceFrom(row, i + 1));
}

/**
 * Para cada fonte de docs (não catálogo) que veio da busca, expande o conteúdo com os
 * chunks do mesmo documento de duas formas:
 *
 * 1. Documento pequeno (total ≤ FULL_DOC_CHAR_LIMIT): substitui o chunk avulso pelo
 *    artigo inteiro. Resolve artigos de referência como "Modelo de dimensionamento" e
 *    "Portas e endereços", onde a busca acha a introdução mas a tabela está em outro chunk.
 *
 * 2. Documento grande: inclui os chunks adjacentes (±ADJACENT_WINDOW) dentro de
 *    MAX_CONTENT_CHARS. Comportamento anterior, com janela maior.
 *
 * Entradas do catálogo (catalog_entry_id não nulo) e resultados semânticos sem chunk_index
 * são ignorados: eles já chegam completos por outras rotas.
 */
async function expandAdjacent(
  supabase: SupabaseClient,
  ordered: Row[],
  knownRows: Map<string, Row>,
): Promise<Row[]> {
  type AdjRow = {
    id: string;
    document_id: string;
    chunk_index: number;
    content: string;
    metadata: Record<string, unknown> | null;
    catalog_entry_id: string | null;
    kb_documents: { url: string; title: string | null } | null;
  };

  const targets: { row: Row; docId: string }[] = [];
  for (const row of ordered) {
    if (row.catalog_entry_id) continue;
    if (!row.document_id || row.chunk_index == null) continue;
    targets.push({ row, docId: row.document_id });
  }
  if (targets.length === 0) return ordered;

  const docIds = [...new Set(targets.map((t) => t.docId))];

  // Query separada por documento para garantir que nenhum seja cortado por um limit global.
  const byDoc = new Map<string, AdjRow[]>();
  for (const docId of docIds) {
    const { data } = await supabase
      .from("kb_chunks")
      .select("id, document_id, chunk_index, content, metadata, catalog_entry_id, kb_documents(url, title)")
      .eq("document_id", docId)
      .order("chunk_index")
      .limit(100);
    const list: AdjRow[] = [];
    for (const r of (data ?? []) as unknown as AdjRow[]) {
      if (r.kb_documents) list.push(r);
    }
    if (list.length > 0) byDoc.set(docId, list);
  }

  // Documentos cujo total cabe no limite → entregues inteiros numa fonte só.
  const fullDocIds = new Set<string>();
  for (const [docId, chunks] of byDoc) {
    const total = chunks.reduce((n, c) => n + c.content.length, 0);
    console.info(`[expandAdjacent] doc ${docId}: ${chunks.length} chunks, ${total} chars, full=${total <= FULL_DOC_CHAR_LIMIT}`);
    if (total <= FULL_DOC_CHAR_LIMIT) fullDocIds.add(docId);
  }

  const seenFullDoc = new Set<string>();

  return ordered.flatMap((row) => {
    if (row.catalog_entry_id || !row.document_id || row.chunk_index == null) return [row];

    const docId = row.document_id;
    const siblings = byDoc.get(docId) ?? [];

    // Documento pequeno: artigo inteiro em ordem.
    if (fullDocIds.has(docId)) {
      if (seenFullDoc.has(docId)) return [];
      seenFullDoc.add(docId);
      const full = [...siblings]
        .sort((a, b) => a.chunk_index - b.chunk_index)
        .map((s) => s.content)
        .join("\n\n---\n\n")
        .slice(0, MAX_CONTENT_CHARS);
      return [{ ...row, content: full }];
    }

    // Documento grande: janela de adjacentes ±ADJACENT_WINDOW.
    const lo = row.chunk_index - ADJACENT_WINDOW;
    const hi = row.chunk_index + ADJACENT_WINDOW;
    const adjacent = siblings
      .filter((s) => s.chunk_index >= lo && s.chunk_index <= hi && s.id !== row.id && !knownRows.has(s.id))
      .sort((a, b) => a.chunk_index - b.chunk_index);

    if (adjacent.length === 0) return [row];

    const before = adjacent.filter((s) => s.chunk_index < (row.chunk_index as number));
    const after = adjacent.filter((s) => s.chunk_index > (row.chunk_index as number));
    let combined = row.content;
    for (const s of [...before.reverse(), ...after]) {
      const sep = "\n\n---\n\n";
      const addition = s.chunk_index < (row.chunk_index as number)
        ? sep + s.content + "\n\n" + combined
        : combined + sep + s.content;
      if (addition.length > MAX_CONTENT_CHARS) break;
      combined = addition;
    }
    return [{ ...row, content: combined }];
  });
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
