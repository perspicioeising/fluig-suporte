/**
 * Ingestão da Central de Atendimento TOTVS (Zendesk Help Center) — artigos públicos do Fluig.
 *
 * Diferente do TDN (bloqueado por Cloudflare, exige HTML salvo à mão), a Central roda Zendesk
 * e expõe uma API pública de Help Center que responde sem login. Então aqui a ingestão é
 * automática, direto do servidor: pagina a categoria do Fluig e converte o corpo HTML de cada
 * artigo em trechos de texto para a base de conhecimento.
 *
 * Só leitura de conteúdo público oficial. Nada é inventado.
 */

import * as cheerio from "cheerio";
import type { AnyNode } from "domhandler";
import type { ParsedDocument, ParseResult, SourceDefinition } from "./lib/types";
import { squash } from "./lib/signature";

/**
 * Categoria "TOTVS Fluig" do Help Center (reorganizado em out/2026: ids e URLs dos artigos mudaram).
 * Dentro dela, as seções abaixo e todas as subseções. A Plataforma é obrigatória; as demais entram
 * quando existirem. O iPaaS fica de fora (produto separado, sem relação com o server.log do Fluig).
 */
const FLUIG_CATEGORY_ID = "56477174164755";
const PLATFORM_SECTION_NAME = "TOTVS Fluig Plataforma";
export const INCLUDED_SECTION_NAMES = [PLATFORM_SECTION_NAME, "TOTVS Fluig - Identity", "TOTVS ESB", "TOTVS ECM"];
const BASE = "https://centraldeatendimento.totvs.com/api/v2/help_center/pt-br";
const PER_PAGE = 100;
const MAX_PAGES = 50; // teto de segurança (até 5000 artigos)
const MAX_CHUNK_CHARS = 4000;

export const CENTRAL_SOURCE_PREFIX = "central-";

type ZendeskArticle = {
  id: number;
  html_url: string;
  name: string;
  title: string;
  body: string | null;
  label_names?: string[];
  draft?: boolean;
  section_id?: number;
};

type Section = { id: number; name: string; parent_section_id: number | null };

type ArticlesPage = {
  articles: ZendeskArticle[];
  page: number;
  page_count: number;
  next_page: string | null;
};

async function getJson<T>(url: string, what: string): Promise<T> {
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`HTTP ${res.status} ao listar ${what}.`);
  return (await res.json()) as T;
}

/** Ids da seção "TOTVS Fluig Plataforma" e de todas as subseções (qualquer profundidade). */
export function platformSectionIds(sections: Section[], rootName = PLATFORM_SECTION_NAME): Set<number> {
  const root = sections.find((s) => s.name.trim() === rootName && s.parent_section_id === null);
  if (!root) return new Set();
  const ids = new Set([root.id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const s of sections) {
      if (s.parent_section_id !== null && ids.has(s.parent_section_id) && !ids.has(s.id)) {
        ids.add(s.id);
        grew = true;
      }
    }
  }
  return ids;
}

/** Ids de todas as seções incluídas (e subseções). */
export function includedSectionIds(sections: Section[], names: string[] = INCLUDED_SECTION_NAMES): Set<number> {
  const ids = new Set<number>();
  for (const name of names) for (const id of platformSectionIds(sections, name)) ids.add(id);
  return ids;
}

/**
 * Artigos oficiais da Central FORA da categoria "TOTVS Fluig" que importam para o suporte do Fluig.
 * Nenhum filtro automático os pega sem trazer milhares de artigos de outros produtos (título "CST -
 * ...", sem "Fluig" no texto), então entram pelo número, com o motivo. Só públicos e publicados: a
 * API anônima não devolve artigo restrito, e rascunho é ignorado. Artigo que sumir gera aviso.
 */
export const EXTRA_ARTICLES: readonly { id: string; reason: string }[] = [
  {
    id: "56835637558547",
    reason: "CST - GSEN – Como Distribuir Licenças: distribuição de licenças no Portal do Cliente TOTVS, usada para liberar as licenças do Fluig (pedido do time de suporte).",
  },
];

/** Busca os artigos adicionais pelo número. Falha de um artigo vira aviso, não derruba a importação. */
async function fetchExtraArticles(warnings: string[]): Promise<ZendeskArticle[]> {
  const out: ZendeskArticle[] = [];
  for (const { id } of EXTRA_ARTICLES) {
    const res = await fetch(`${BASE}/articles/${id}.json`, { headers: { Accept: "application/json" } });
    if (!res.ok) {
      warnings.push(`Artigo adicional ${id}: HTTP ${res.status} (removido, despublicado ou restrito na Central).`);
      continue;
    }
    const data = (await res.json()) as { article?: ZendeskArticle };
    if (data.article) out.push(data.article);
  }
  return out;
}

async function fetchArticles(limit?: number): Promise<ZendeskArticle[]> {
  const sections: Section[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const data = await getJson<{ sections: Section[]; next_page: string | null }>(
      `${BASE}/categories/${FLUIG_CATEGORY_ID}/sections.json?per_page=${PER_PAGE}&page=${page}`,
      `as seções (página ${page})`,
    );
    sections.push(...(data.sections ?? []));
    if (!data.next_page) break;
  }
  if (platformSectionIds(sections).size === 0) throw new Error(`Seção "${PLATFORM_SECTION_NAME}" não encontrada na Central: a estrutura mudou de novo.`);
  const allowed = includedSectionIds(sections);
  for (const name of INCLUDED_SECTION_NAMES) {
    if (platformSectionIds(sections, name).size === 0) console.warn(`  (aviso) Seção "${name}" não encontrada na Central; seguindo sem ela.`);
  }

  const all: ZendeskArticle[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const data = await getJson<ArticlesPage>(
      `${BASE}/categories/${FLUIG_CATEGORY_ID}/articles.json?per_page=${PER_PAGE}&page=${page}`,
      `os artigos (página ${page})`,
    );
    all.push(...(data.articles ?? []).filter((a) => a.section_id !== undefined && allowed.has(a.section_id)));
    if (limit && all.length >= limit) return all.slice(0, limit);
    if (!data.next_page || page >= data.page_count) break;
  }
  return all;
}

/** Converte o HTML do corpo do artigo em texto corrido, preservando listas e blocos de código. */
export function htmlToText(html: string): string {
  const $ = cheerio.load(html);
  const lines: string[] = [];

  const tagOf = (el: AnyNode): string | null =>
    el.type === "tag" ? (el as { tagName: string }).tagName.toLowerCase() : null;

  const walkBlock = (el: AnyNode) => {
    const tag = tagOf(el);
    if (!tag) {
      // nó de texto solto no topo
      if (el.type === "text") {
        const t = squash((el as { data?: string }).data);
        if (t) lines.push(t);
      }
      return;
    }
    const $el = $(el);
    if (tag === "pre" || tag === "code") {
      const code = $el.text().replace(/\u00a0/g, " ").trimEnd();
      if (code.trim()) lines.push("```", code, "```");
      return;
    }
    if (tag === "ul" || tag === "ol") {
      $el.children("li").each((_, li) => {
        const t = squash($(li).text());
        if (t) lines.push(`- ${t}`);
      });
      return;
    }
    if (tag === "table") {
      $el.find("tr").each((_, tr) => {
        const cells = $(tr)
          .find("th,td")
          .map((_, c) => squash($(c).text()))
          .get()
          .filter(Boolean);
        if (cells.length) lines.push(cells.join(" | "));
      });
      return;
    }
    // parágrafos, títulos, divs: texto achatado
    const t = squash($el.text());
    if (t) lines.push(t);
  };

  // Percorre os blocos de nível superior; se não houver, usa o texto todo.
  const blocks = $.root().children().toArray();
  if (blocks.length > 0) {
    for (const el of blocks) walkBlock(el);
  } else {
    const t = squash($.root().text());
    if (t) lines.push(t);
  }
  return lines.join("\n");
}

/** Quebra o texto do artigo em trechos de até MAX_CHUNK_CHARS, sem cortar no meio de linha. */
export function chunkText(title: string, text: string): ParsedDocument["chunks"] {
  const chunks: ParsedDocument["chunks"] = [];
  const paragraphs = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  let buffer = "";
  const flush = () => {
    const content = `${title}\n\n${buffer.trim()}`;
    if (buffer.trim()) chunks.push({ headingPath: [title], content });
    buffer = "";
  };
  for (const p of paragraphs) {
    if (buffer.length + p.length + 2 > MAX_CHUNK_CHARS && buffer) flush();
    buffer += (buffer ? "\n\n" : "") + p;
  }
  flush();
  // Artigo sem parágrafos detectáveis: um único trecho com o texto inteiro (truncado).
  if (chunks.length === 0 && text.trim()) {
    chunks.push({ headingPath: [title], content: `${title}\n\n${text.trim()}`.slice(0, MAX_CHUNK_CHARS) });
  }
  return chunks;
}

/** Nome enxuto do artigo (remove o prefixo "Fluig - Plataforma - XXX - "). */
export function cleanName(name: string): string {
  return squash(name).replace(/^Fluig\s*-\s*Plataforma\s*-\s*[A-Z]{2,4}\s*-\s*/i, "");
}

export async function ingestCentralHelp(limit?: number): Promise<ParseResult> {
  const warnings: string[] = [];
  const sources: SourceDefinition[] = [];
  const documents: ParsedDocument[] = [];

  const articles = await fetchArticles(limit);
  console.log(`  ${articles.length} artigos públicos do Fluig listados na Central.`);
  // Adicionais (fora da categoria do Fluig): entram junto, inclusive para a remoção de sumidos não apagá-los.
  if (!limit) {
    const listed = new Set(articles.map((a) => a.id));
    const extras = (await fetchExtraArticles(warnings)).filter((a) => !listed.has(a.id));
    articles.push(...extras);
    console.log(`  ${extras.length} de ${EXTRA_ARTICLES.length} artigo(s) adicional(is) fora da categoria do Fluig.`);
  }

  for (const a of articles) {
    if (a.draft || !a.body) {
      warnings.push(`Artigo ${a.id} sem corpo ou em rascunho, ignorado.`);
      continue;
    }
    const text = htmlToText(a.body);
    if (!text.trim()) {
      warnings.push(`Artigo ${a.id} ("${a.name}") sem texto após conversão, ignorado.`);
      continue;
    }
    const title = squash(a.title || a.name);
    const chunks = chunkText(title, text);
    if (chunks.length === 0) continue;

    const slug = `${CENTRAL_SOURCE_PREFIX}${a.id}`;
    sources.push({
      slug,
      name: `Central - ${cleanName(a.name)}`.slice(0, 160),
      kind: "docs",
      url: a.html_url,
    });
    documents.push({ sourceSlug: slug, url: a.html_url, title, chunks });
  }

  console.log(`  ${documents.length} artigos convertidos em ${documents.reduce((n, d) => n + d.chunks.length, 0)} trechos.`);
  return { entries: [], warnings, sources, documents };
}
