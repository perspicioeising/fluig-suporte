import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { expandQuestionTerms } from "./glossary";
import { semanticSearch, type KbHit } from "./lynn";
import { expandRows, MAX_CONTENT_CHARS, type SiblingChunk } from "./expand-sources";
import { mergeSources, stripKbHeader } from "./merge-sources";
import type { Source } from "./types";
import { logEvidenceOf, ruleDocument, withDetectedIssues, type LogEvidence } from "./log-evidence";
import type { KnownIssue } from "@/modules/support/known-issues";
import { HTTPS_ACCESS_FAILURE } from "./scenarios";
import { citationMatches, extractLogLines } from "@/modules/support/log-citations";
import { caseDocument, matchCasesBySignals, normalizedMessages, searchCasesByText, type CaseHit } from "@/modules/cases/case-search";
import { supportCasesOrEmpty } from "@/modules/cases/case-index-server";
import { loadLogCitations } from "@/modules/support/log-citations-server";

export type RetrievedSource = Source & { content: string };

const MAX_SOURCES = 10;
const MAX_BOOSTED = 4;
// Limites por fonte e expansão com trechos vizinhos: ver expand-sources.ts.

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
  /** Limite de caracteres desta fonte (a principal recebe mais; ver expand-sources.ts). */
  maxChars?: number;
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

  const content = row.content.slice(0, row.maxChars ?? MAX_CONTENT_CHARS);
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
  // Depois de configurar HTTPS o Fluig "não sobe" ou não abre: quase sempre ele subiu e o acesso é que falha.
  [HTTPS_ACCESS_FAILURE, "Falha de acesso no Fluig após configurar HTTPS"],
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
  options: { detectedIssues?: KnownIssue[]; caseText?: string } = {},
): Promise<RetrievedSource[]> {
  // Perguntas curtas costumam ser continuações ("e o retorno?"): inclui a anterior.
  // Limita a query a 400 chars para não corromper o websearch_to_tsquery com textos longos
  // (ex.: pergunta anterior contendo tabelas, e-mails ou logs colados pelo usuário).
  const prevSnippet = previousQuestion ? previousQuestion.slice(0, 200) : undefined;
  const query = question.length < 60 && prevSnippet
    ? `${prevSnippet} ${question}`.slice(0, 400)
    : question.slice(0, 400);

  // Log colado na pergunta: causa, regras do Fluig Hubble e buscas focadas (ver log-evidence.ts).
  // No assistente do log, entram também as regras que a análise já detectou no arquivo.
  const evidence = withDetectedIssues(logEvidenceOf(question), options.detectedIssues ?? []);
  // Busca semântica no LYNN em paralelo (vazia se não estiver configurada ou falhar). Com log, vai a
  // causa do erro (a linha inteira tem data, thread e IP, que só atrapalham).
  const semanticPromise = semanticSearch(
    evidence?.causes.length ? `${evidence.causes.join(" ")} ${question.slice(0, 200)}`.slice(0, 400) : query,
  );

  const rows = new Map<string, Row>();
  const boostedIds: string[] = [];
  if (evidence) await addLogEvidence(supabase, evidence, rows, boostedIds);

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

  // Regras do Fluig Hubble reconhecidas no log vêm primeiro (curadas a partir da documentação oficial).
  const rules: RetrievedSource[] = (evidence?.issues ?? []).map((issue, i) => {
    const doc = ruleDocument(issue);
    return {
      index: i + 1,
      title: doc.title.slice(0, 160),
      url: doc.url,
      kind: "regra",
      entryId: null,
      snippet: doc.content.replace(/\s+/g, " ").slice(0, 220),
      content: doc.content,
    };
  });
  const docs = expandedRows.map((row, i) => sourceFrom(row, rules.length + i + 1));
  // Casos resolvidos do suporte (tickets anonimizados), depois da documentação oficial: pela mesma
  // assinatura do erro (log da pergunta ou do contexto do chat do log) e, sem log, por palavras.
  const cases = await relatedCases(query, evidence, options.caseText);
  const caseSources: RetrievedSource[] = cases.map((h, i) => ({
    index: rules.length + docs.length + i + 1,
    title: `Caso resolvido: ${h.case.title}`.slice(0, 160),
    url: CASES_HELP_URL,
    kind: "caso",
    entryId: null,
    caseId: h.case.id,
    snippet: (h.case.cause?.value ?? h.case.resolution?.value ?? h.case.answer?.value ?? h.case.problem?.value ?? "").replace(/\s+/g, " ").slice(0, 220),
    content: caseDocument(h.case),
  }));
  return [...rules, ...docs, ...caseSources];
}

/** Onde o usuário entende o que é um caso resolvido (a fonte não tem URL pública). */
export const CASES_HELP_URL = "/ajuda#casos-resolvidos";
const MAX_CASE_SOURCES = 3;

/** Casos resolvidos ligados à pergunta: primeiro pelo log (assinatura igual), depois por palavras. */
async function relatedCases(query: string, evidence: LogEvidence | null, caseText?: string): Promise<CaseHit[]> {
  const cases = await supportCasesOrEmpty();
  if (cases.length === 0) return [];
  const lines = [
    ...(evidence?.messages ?? []).map((m) => ({ level: m.level, message: m.message })),
    ...extractLogLines((caseText ?? "").slice(0, 60_000)).filter((l) => l.level !== "INFO"),
  ];
  const byLog = matchCasesBySignals(normalizedMessages(lines), cases, MAX_CASE_SOURCES);
  if (byLog.length >= MAX_CASE_SOURCES) return byLog;
  const byText = searchCasesByText(query, cases, MAX_CASE_SOURCES).filter((h) => !byLog.some((x) => x.case.id === h.case.id));
  return [...byLog, ...byText].slice(0, MAX_CASE_SOURCES);
}

/** Palavra mais longa da busca (≥ 8 letras), sem acento e em minúsculas; null se só há termos comuns. */
export function distinctiveTerm(query: string): string | null {
  const words = fold(query).split(/[^a-z0-9_]+/).filter((w) => w.length >= 8);
  return words.sort((a, b) => b.length - a.length)[0] ?? null;
}

type RpcRow = {
  chunk_id: string;
  document_id: string;
  content: string;
  metadata: Record<string, unknown> | null;
  catalog_entry_id: string | null;
  source_url: string;
  source_title: string | null;
};

/**
 * Fontes guiadas pelo log da pergunta, antes da busca geral: o artigo oficial de cada regra
 * reconhecida, os artigos que citam a mesma mensagem (índice de citações) e a busca por palavra-chave
 * só com a causa do erro. Falha aqui não derruba a resposta (a busca geral continua).
 */
async function addLogEvidence(supabase: SupabaseClient, evidence: LogEvidence, rows: Map<string, Row>, boostedIds: string[]) {
  const urls = new Set(evidence.issues.map((k) => k.reference).filter((u): u is string => Boolean(u)));
  try {
    const citations = await loadLogCitations();
    for (const m of evidence.messages) {
      for (const c of citations) if (citationMatches(m.norm, c.norm, m.level !== "INFO")) for (const d of c.docs) urls.add(d.url);
    }
  } catch {
    /* índice indisponível: segue com as regras e a busca focada */
  }
  if (urls.size > 0) {
    const { data: docs } = await supabase.from("kb_documents").select("id").in("url", [...urls].slice(0, 6));
    const docIds = (docs ?? []).map((d: { id: string }) => d.id);
    if (docIds.length > 0) {
      const { data } = await supabase
        .from("kb_chunks")
        .select("id, document_id, chunk_index, content, metadata, catalog_entry_id, kb_documents(url, title)")
        .in("document_id", docIds)
        .eq("chunk_index", 0)
        .limit(docIds.length);
      for (const r of (data ?? []) as unknown as (Omit<Row, "url" | "title"> & { kb_documents: { url: string; title: string | null } | null })[]) {
        if (!r.kb_documents || rows.has(r.id)) continue;
        rows.set(r.id, { ...r, url: r.kb_documents.url, title: r.kb_documents.title });
        boostedIds.push(r.id);
      }
    }
  }
  for (const q of evidence.queries) {
    const { data } = await supabase.rpc("search_kb_chunks", { query_text: q, match_count: 3 });
    // Só entra o trecho que traz o termo mais específico da busca (ex.: ExtractingRequestHandler):
    // a busca por palavra-chave casa termos genéricos ("error", "class") em páginas sem relação.
    const key = distinctiveTerm(q);
    for (const r of (data ?? []) as RpcRow[]) {
      if (rows.has(r.chunk_id)) continue;
      if (key && !fold(r.content).includes(key)) continue;
      rows.set(r.chunk_id, {
        id: r.chunk_id,
        document_id: r.document_id,
        content: r.content,
        metadata: r.metadata,
        catalog_entry_id: r.catalog_entry_id,
        url: r.source_url,
        title: r.source_title,
      });
      boostedIds.push(r.chunk_id);
    }
  }
}

/**
 * Busca todos os trechos dos documentos citados e monta o texto de cada fonte com os vizinhos
 * (regras e limites em expand-sources.ts: a fonte principal pode levar o artigo inteiro).
 * Entradas do catálogo e resultados semânticos sem chunk_index ficam como vieram.
 */
async function expandAdjacent(
  supabase: SupabaseClient,
  ordered: Row[],
  knownRows: Map<string, Row>,
): Promise<Row[]> {
  const docIds = [
    ...new Set(ordered.filter((r) => !r.catalog_entry_id && r.document_id).map((r) => r.document_id!)),
  ];
  if (docIds.length === 0) return ordered;
  // Query separada por documento para garantir que nenhum seja cortado por um limit global.
  const byDoc = new Map<string, SiblingChunk[]>();
  for (const docId of docIds) {
    const { data } = await supabase
      .from("kb_chunks")
      .select("id, chunk_index, content")
      .eq("document_id", docId)
      .order("chunk_index")
      .limit(100);
    const list = (data ?? []) as SiblingChunk[];
    if (list.length > 0) byDoc.set(docId, list);
  }
  return expandRows(ordered, byDoc, new Set(knownRows.keys()));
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
          // Sem chunk_index: expand-sources localiza o trecho no documento pelo texto.
          document_id: hit.documentId,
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
