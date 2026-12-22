/**
 * Busca no server.log INTEIRO, em todos os níveis (INFO inclusive), lendo em streaming no navegador
 * (o arquivo não sai da máquina). A análise guarda só erros e avisos, e deles só as primeiras e as
 * últimas ocorrências de cada padrão; o explorador e o assistente usam esta busca para achar tudo:
 * número de solicitação, mensagem de evento, texto livre, ou todos os eventos de um nível (INFO).
 *
 * Vários termos numa leitura só. Para cada termo: total de linhas, por nível, por hora, categorias,
 * primeira e última ocorrência, as primeiras N linhas (para listar), as últimas (amostra do fim) e
 * os padrões de mensagem com a contagem (com teto, para a memória não crescer com o arquivo).
 * Linhas de continuação (stack trace) herdam data, nível e categoria da linha de cabeçalho.
 *
 * Arquivo grande: searchRange lê um trecho (Web Worker) e mergeResults junta os trechos na ordem.
 */
import { assumedLogDate, parseLogHeadFull, type LogLevel } from "./log-parser";

/**
 * Padrão para agrupar as linhas achadas: categoria + começo da mensagem, com ids (tudo que tem
 * dígito), textos entre aspas e URLs normalizados. Mais grosso que a assinatura dos erros: nas linhas
 * INFO quase todo evento muda um id ou um SQL, e a assinatura fina virava um padrão por linha.
 */
export function searchPatternOf(category: string, message: string): string {
  const m = message
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s"'<>]+/gi, "<url>")
    .replace(/(["'`])[^"'`\n]{0,200}\1/g, "<str>")
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "<email>")
    .replace(/\b[\w-]*\d[\w-]*\b/g, "#")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 72);
  return `${category}|${m}`;
}

/** Termo serializável (vai para o Web Worker). */
export type SearchSpec = { kind: "texto"; text: string } | { kind: "numero"; n: number } | { kind: "nivel"; level: LogLevel };

export type SearchTerm = {
  /** Como o termo aparece para o usuário e para a IA. */
  label: string;
  kind: "texto" | "numero" | "nivel";
  spec: SearchSpec;
  /** Linha original, versão "dobrada" (minúsculas, sem acento) e se a linha é cabeçalho de evento. */
  test: (line: string, folded: string, head?: { level: LogLevel } | null) => boolean;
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

/** Padrão de mensagem (mesma assinatura do agrupamento do explorador). */
export type SearchGroup = {
  signature: string;
  count: number;
  level: LogLevel | null;
  category: string | null;
  /** Primeira linha do padrão (exemplo). */
  first: SearchHit;
  lastLine: number;
  lastEpochMs: number | null;
  /** As primeiras linhas do padrão (para navegar entre ocorrências). */
  lines: number[];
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
  /** Padrões de mensagem (até MAX_GROUPS). */
  groups: SearchGroup[];
  /** Linhas que não couberam nos padrões guardados (teto de memória). */
  ungrouped: number;
};

export type FullSearchResult = {
  terms: TermResult[];
  linesRead: number;
  /** Bytes lidos (com prazo, pode ser menos que o arquivo). */
  bytesRead: number;
  /** Parou antes do fim (prazo). Na leitura contínua, a linha onde parou. */
  stoppedAtLine?: number;
};

const MAX_TEXT = 600;
const TAIL = 15;
/** Padrões guardados por termo e linhas guardadas por padrão. */
export const MAX_GROUPS = 3000;
const LINES_PER_GROUP = 60;

/** Minúsculas e sem acento, rápido (só faz o NFD quando a linha tem caractere fora do ASCII). */
export function fold(s: string): string {
  const lower = s.toLowerCase();
  return /[^\x00-\x7f]/.test(lower) ? lower.normalize("NFD").replace(/[\u0300-\u036f]/g, "") : lower;
}

/** Unidades que indicam medida (tempo, tamanho, quantidade), não um número de solicitação. */
const UNIT = "(?:ms|s|seg|segundos?|min|minutos?|h|horas?|bytes?|b|kb|mb|gb|%|linhas?|registros?|rows?)\\b";

/** Termo a partir da forma serializável (no Web Worker as funções não atravessam). */
export function termOf(spec: SearchSpec): SearchTerm {
  if (spec.kind === "texto") {
    const label = spec.text.trim();
    const needle = fold(label);
    return { label, kind: "texto", spec, test: (_line, folded) => folded.includes(needle) };
  }
  if (spec.kind === "numero") {
    const s = String(spec.n);
    const re = new RegExp(`(?<![\\w.,:/-])${s}(?![\\w]|[.,:]\\d|\\s*${UNIT})`, "i");
    return { label: s, kind: "numero", spec, test: (line) => line.includes(s) && re.test(line) };
  }
  // Nível: só os eventos (linha de cabeçalho), não as linhas de continuação.
  const level = spec.level;
  return { label: level, kind: "nivel", spec, test: (_line, _folded, head) => head?.level === level };
}

/** Texto livre: contém, sem diferenciar maiúsculas nem acentos. */
export const textTerm = (text: string) => termOf({ kind: "texto", text });
/** Número (solicitação, documento): isolado, sem fazer parte de outro número, data ou medida. */
export const numberTerm = (n: number) => termOf({ kind: "numero", n });
/** Todos os eventos de um nível (ex.: INFO). */
export const levelTerm = (level: LogLevel) => termOf({ kind: "nivel", level });

const emptyResult = (term: SearchTerm): TermResult => ({ term, total: 0, byLevel: {}, byHour: {}, byCategory: {}, first: null, last: null, hits: [], tail: [], groups: [], ungrouped: 0 });

type ReadOpts = { maxHits?: number; signal?: AbortSignal; deadline?: number; onBytes?: (bytes: number) => void };

/**
 * Lê `file` de `start` a `end` (o trecho começa no início da linha `startLine`) e conta os termos.
 * O trecho seguinte começa onde este termina; mergeResults junta na ordem.
 */
export async function searchRange(
  file: File,
  specs: SearchSpec[],
  range: { start: number; end: number; startLine: number },
  opts: ReadOpts = {},
): Promise<FullSearchResult> {
  const maxHits = opts.maxHits ?? 2000;
  const assumed = assumedLogDate(file);
  const terms = specs.map(termOf);
  const results = terms.map(emptyResult);
  const groupMaps = terms.map(() => new Map<string, SearchGroup>());
  const decoder = new TextDecoder("utf-8", { ignoreBOM: range.start !== 0 });
  const reader = file.slice(range.start, range.end).stream().getReader();
  let lineNo = range.startLine;
  let carry = "";
  let head: ReturnType<typeof parseLogHeadFull> = null;
  let headSig: string | null = null;
  const needFold = terms.some((t) => t.kind === "texto");

  const take = (raw: string) => {
    const text = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    const own = parseLogHeadFull(text, assumed);
    if (own) {
      head = own;
      headSig = null;
    }
    const folded = needFold ? fold(text) : text;
    for (let t = 0; t < terms.length; t++) {
      if (!terms[t].test(text, folded, own)) continue;
      const r = results[t];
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
      // Padrão: o da mensagem do evento (linha de continuação conta no evento dela).
      const sig = head ? (headSig ??= searchPatternOf(head.category, head.message)) : `?${text.slice(0, 72)}`;
      const groups = groupMaps[t];
      const g = groups.get(sig);
      if (g) {
        g.count++;
        g.lastLine = lineNo;
        g.lastEpochMs = hit.epochMs;
        if (g.lines.length < LINES_PER_GROUP) g.lines.push(lineNo);
      } else if (groups.size < MAX_GROUPS) {
        groups.set(sig, { signature: sig, count: 1, level: hit.level, category: hit.category, first: hit, lastLine: lineNo, lastEpochMs: hit.epochMs, lines: [lineNo] });
      } else r.ungrouped++;
    }
    lineNo++;
  };

  let stopped = false;
  let bytesRead = 0;
  try {
    for (;;) {
      if (opts.signal?.aborted) throw new DOMException("Busca cancelada.", "AbortError");
      const { value, done } = await reader.read();
      if (done) break;
      bytesRead += value.byteLength;
      opts.onBytes?.(value.byteLength);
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
      if (opts.deadline !== undefined && Date.now() > opts.deadline) {
        stopped = true;
        break;
      }
    }
    if (!stopped) {
      carry += decoder.decode();
      if (carry) take(carry);
    }
  } finally {
    reader.cancel().catch(() => {});
  }
  results.forEach((r, i) => (r.groups = [...groupMaps[i].values()]));
  return { terms: results, linesRead: lineNo - range.startLine, bytesRead, ...(stopped ? { stoppedAtLine: lineNo - 1 } : {}) };
}

/** Lê o arquivo inteiro numa passada (sem Web Worker). */
export function searchLogFile(
  file: File,
  terms: SearchTerm[],
  opts: { maxHits?: number; signal?: AbortSignal; deadline?: number; onProgress?: (bytesRead: number, total: number) => void } = {},
): Promise<FullSearchResult> {
  let read = 0;
  return searchRange(
    file,
    terms.map((t) => t.spec),
    { start: 0, end: file.size, startLine: 1 },
    { ...opts, onBytes: (n) => opts.onProgress?.((read += n), file.size) },
  ).then((r) => ({ ...r, terms: r.terms.map((x, i) => ({ ...x, term: terms[i] })) }));
}

/** Junta os resultados dos trechos (na ordem do arquivo) num só. */
export function mergeResults(parts: FullSearchResult[], terms: SearchTerm[], maxHits = 2000): FullSearchResult {
  const out = terms.map(emptyResult);
  let linesRead = 0;
  let bytesRead = 0;
  let stoppedAtLine: number | undefined;
  for (const p of parts) {
    linesRead += p.linesRead;
    bytesRead += p.bytesRead;
    if (p.stoppedAtLine !== undefined) stoppedAtLine = Math.min(stoppedAtLine ?? Infinity, p.stoppedAtLine);
  }
  terms.forEach((_t, i) => {
    const r = out[i];
    const groups = new Map<string, SearchGroup>();
    for (const p of parts) {
      const x = p.terms[i];
      if (!x) continue;
      r.total += x.total;
      for (const [k, v] of Object.entries(x.byLevel)) r.byLevel[k as LogLevel] = (r.byLevel[k as LogLevel] ?? 0) + (v ?? 0);
      for (const [k, v] of Object.entries(x.byHour)) r.byHour[k] = (r.byHour[k] ?? 0) + v;
      for (const [k, v] of Object.entries(x.byCategory)) r.byCategory[k] = (r.byCategory[k] ?? 0) + v;
      r.first ??= x.first;
      if (x.last) r.last = x.last;
      // Linhas: as primeiras do arquivo; o fim vem do último trecho com resultado.
      for (const h of [...x.hits, ...x.tail]) {
        if (r.hits.length < maxHits) r.hits.push(h);
        else {
          r.tail.push(h);
          if (r.tail.length > TAIL) r.tail.shift();
        }
      }
      r.ungrouped += x.ungrouped;
      for (const g of x.groups) {
        const cur = groups.get(g.signature);
        if (cur) {
          cur.count += g.count;
          cur.lastLine = g.lastLine;
          cur.lastEpochMs = g.lastEpochMs;
          if (cur.lines.length < LINES_PER_GROUP) cur.lines.push(...g.lines.slice(0, LINES_PER_GROUP - cur.lines.length));
        } else if (groups.size < MAX_GROUPS) groups.set(g.signature, { ...g, lines: [...g.lines] });
        else r.ungrouped += g.count;
      }
    }
    r.groups = [...groups.values()];
  });
  return { terms: out, linesRead, bytesRead, ...(stoppedAtLine !== undefined ? { stoppedAtLine } : {}) };
}
