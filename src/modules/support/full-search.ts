/**
 * Busca no server.log INTEIRO, em todos os níveis (INFO inclusive), lendo em streaming no navegador
 * (o arquivo não sai da máquina). A análise guarda só erros e avisos, e deles só as primeiras e as
 * últimas ocorrências de cada padrão; o explorador e o assistente usam esta busca para achar tudo:
 * número de solicitação, mensagem de evento, texto livre.
 *
 * Vários termos numa leitura só. Para cada termo: total de linhas, por nível, por hora, categorias,
 * primeira e última ocorrência, as primeiras N linhas (para listar) e as últimas (amostra do fim).
 * Linhas de continuação (stack trace) herdam data, nível e categoria da linha de cabeçalho.
 */
import { assumedLogDate, parseLogHeadFull, type LogLevel } from "./log-parser";

export type SearchTerm = {
  /** Como o termo aparece para o usuário e para a IA. */
  label: string;
  kind: "texto" | "numero";
  /** Recebe a linha original e a versão "dobrada" (minúsculas, sem acento). */
  test: (line: string, folded: string) => boolean;
};

export type SearchHit = {
  line: number;
  epochMs: number | null;
  timestamp: string | null;
  level: LogLevel | null;
  category: string | null;
  thread: string | null;
  text: string;
};

export type TermResult = {
  term: SearchTerm;
  total: number;
  byLevel: Partial<Record<LogLevel, number>>;
  /** "YYYY-MM-DDTHH" → linhas. */
  byHour: Record<string, number>;
  byCategory: Record<string, number>;
  first: SearchHit | null;
  last: SearchHit | null;
  /** As primeiras `maxHits` linhas, na ordem do arquivo. */
  hits: SearchHit[];
  /** As últimas linhas (amostra do fim, quando há mais que `maxHits`). */
  tail: SearchHit[];
};

export type FullSearchResult = {
  terms: TermResult[];
  linesRead: number;
  /** Parou antes do fim (prazo): até esta linha. */
  stoppedAtLine?: number;
};

const MAX_TEXT = 600;
const TAIL = 15;

/** Minúsculas e sem acento, rápido (só faz o NFD quando a linha tem caractere fora do ASCII). */
export function fold(s: string): string {
  const lower = s.toLowerCase();
  return /[^\x00-\x7f]/.test(lower) ? lower.normalize("NFD").replace(/[\u0300-\u036f]/g, "") : lower;
}

/** Texto livre: contém, sem diferenciar maiúsculas nem acentos. */
export function textTerm(text: string): SearchTerm {
  const needle = fold(text.trim());
  return { label: text.trim(), kind: "texto", test: (_line, folded) => folded.includes(needle) };
}

/** Unidades que indicam medida (tempo, tamanho, quantidade), não um número de solicitação. */
const UNIT = "(?:ms|s|seg|segundos?|min|minutos?|h|horas?|bytes?|b|kb|mb|gb|%|linhas?|registros?|rows?)\\b";

/** Número (solicitação, documento): isolado, sem fazer parte de outro número, data ou medida. */
export function numberTerm(n: number): SearchTerm {
  const re = new RegExp(`(?<![\\w.,:/-])${n}(?![\\w]|[.,:]\\d|\\s*${UNIT})`, "i");
  const s = String(n);
  return { label: s, kind: "numero", test: (line) => line.includes(s) && re.test(line) };
}

/**
 * Lê o arquivo uma vez e conta cada termo. `deadline` (epoch ms) para a leitura e devolve o que
 * achou até ali; `signal` cancela (AbortError).
 */
export async function searchLogFile(
  file: File,
  terms: SearchTerm[],
  opts: { maxHits?: number; signal?: AbortSignal; deadline?: number; onProgress?: (bytesRead: number, total: number) => void } = {},
): Promise<FullSearchResult> {
  const maxHits = opts.maxHits ?? 2000;
  const assumed = assumedLogDate(file);
  const results: TermResult[] = terms.map((term) => ({ term, total: 0, byLevel: {}, byHour: {}, byCategory: {}, first: null, last: null, hits: [], tail: [] }));
  const decoder = new TextDecoder("utf-8");
  const reader = file.stream().getReader();
  let lineNo = 1;
  let carry = "";
  let bytes = 0;
  let head: ReturnType<typeof parseLogHeadFull> = null;
  const needFold = terms.some((t) => t.kind === "texto");

  const take = (raw: string) => {
    const text = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    const own = parseLogHeadFull(text, assumed);
    if (own) head = own;
    const folded = needFold ? fold(text) : text;
    for (const r of results) {
      if (!r.term.test(text, folded)) continue;
      const hit: SearchHit = {
        line: lineNo,
        epochMs: head?.epochMs ?? null,
        timestamp: head?.timestamp ?? null,
        level: head?.level ?? null,
        category: head?.category || null,
        thread: head?.thread || null,
        text: text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text,
      };
      r.total++;
      if (hit.level) r.byLevel[hit.level] = (r.byLevel[hit.level] ?? 0) + 1;
      if (hit.timestamp) {
        const h = hit.timestamp.slice(0, 13);
        r.byHour[h] = (r.byHour[h] ?? 0) + 1;
      }
      if (hit.category) r.byCategory[hit.category] = (r.byCategory[hit.category] ?? 0) + 1;
      r.first ??= hit;
      r.last = hit;
      if (r.hits.length < maxHits) r.hits.push(hit);
      else {
        r.tail.push(hit);
        if (r.tail.length > TAIL) r.tail.shift();
      }
    }
    lineNo++;
  };

  try {
    for (;;) {
      if (opts.signal?.aborted) throw new DOMException("Busca cancelada.", "AbortError");
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      carry += decoder.decode(value, { stream: true });
      let start = 0;
      let nl: number;
      while ((nl = carry.indexOf("\n", start)) >= 0) {
        take(carry.slice(start, nl));
        start = nl + 1;
      }
      carry = carry.slice(start);
      // Uma "linha" gigante sem quebra: guarda só o começo.
      if (carry.length > 2_000_000) carry = carry.slice(0, MAX_TEXT * 2);
      opts.onProgress?.(bytes, file.size);
      if (opts.deadline !== undefined && Date.now() > opts.deadline && bytes < file.size) {
        return { terms: results, linesRead: lineNo - 1, stoppedAtLine: lineNo - 1 };
      }
    }
    carry += decoder.decode();
    if (carry) take(carry);
  } finally {
    reader.cancel().catch(() => {});
  }
  return { terms: results, linesRead: lineNo - 1 };
}
