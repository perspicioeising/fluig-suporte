/**
 * Mensagens do log que aparecem, iguais, em artigos oficiais (TDN e Central) e que nenhuma regra de
 * problema conhecido já cobre. Entram na mesma lista de "Problemas conhecidos" da Análise, com o
 * artigo como referência (antes eram um cartão à parte, "Mensagens citadas na documentação
 * oficial", que repetia parte dos problemas). Função pura, testada em tests/log-citations.test.ts.
 */
import type { LogLevel } from "./log-parser";
import type { ErrorGroup } from "./log-analysis";
import { matchGroupsToCitations, type CitationDoc, type CitedInfoGroup, type LogCitation } from "./log-citations";
import { groupText } from "./known-issues";

export type DocumentedMessage = {
  key: string;
  level: LogLevel;
  sample: string;
  category: string;
  count: number;
  firstLine: number;
  firstEpochMs: number;
  /** Termo para abrir no Explorador (só WARN/ERROR/FATAL ficam retidos lá). */
  term: string | null;
  /** Trecho como está no artigo. */
  cited: string;
  docs: CitationDoc[];
};

function uniqueDocs(citations: LogCitation[]): CitationDoc[] {
  const out: CitationDoc[] = [];
  for (const c of citations) for (const d of c.docs) if (!out.some((o) => o.url === d.url)) out.push(d);
  return out.slice(0, 3);
}

/**
 * `covered` diz se o padrão já é reconhecido por um problema conhecido (ex.: issueMatches do
 * catálogo): esses ficam de fora para não aparecer duas vezes. Ordena pelo número de ocorrências.
 */
export function documentedMessages(
  groups: ErrorGroup[],
  citedInfo: CitedInfoGroup[] | undefined,
  citations: LogCitation[],
  covered: (sample: string) => boolean,
): DocumentedMessage[] {
  const list: DocumentedMessage[] = [];
  const matches = matchGroupsToCitations(groups, citations);
  for (const g of groups) {
    const hits = matches.get(g.signature);
    // Com as linhas "Caused by:": um problema conhecido reconhecido pela causa também cobre o padrão.
    if (!hits || covered(groupText(g))) continue;
    list.push({
      key: g.signature,
      level: g.level,
      sample: g.sample,
      category: g.category,
      count: g.count,
      firstLine: g.firstLine,
      firstEpochMs: g.firstEpochMs,
      term: g.sample.slice(0, 60),
      cited: hits[0].text,
      docs: uniqueDocs(hits),
    });
  }
  const byNorm = new Map(citations.map((c) => [c.norm, c]));
  for (const g of citedInfo ?? []) {
    const c = byNorm.get(g.norm);
    if (!c || covered(g.sample)) continue;
    list.push({
      key: `info|${g.norm}`,
      level: "INFO",
      sample: g.sample,
      category: g.category,
      count: g.count,
      firstLine: g.firstLine,
      firstEpochMs: g.firstEpochMs,
      term: null,
      cited: c.text,
      docs: uniqueDocs([c]),
    });
  }
  return list.sort((a, b) => b.count - a.count);
}
