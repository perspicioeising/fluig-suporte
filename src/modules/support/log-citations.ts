/**
 * Ligação entre a análise do server.log e os artigos oficiais que citam a MESMA mensagem de log.
 * Funções puras (sem I/O), usadas no servidor (montar o índice), no navegador (comparar com os
 * padrões) e nos Web Workers (comparar linhas INFO durante a leitura). Testadas em
 * tests/log-citations.test.ts.
 *
 * Regra de ligação (conservadora, para não sugerir artigo errado):
 *  - mensagem normalizada idêntica; ou
 *  - trecho citado (>= 30 caracteres) contido na mensagem do log; ou, só para WARN/ERROR/FATAL,
 *  - mensagem do log (>= 30) contida no trecho citado (o artigo costuma emendar texto depois).
 * Citações que são só o nome da exceção ficam fora do índice. Começo igual NÃO basta: mensagens
 * genéricas como "WFLYEJB0034: EJB Invocation failed on component X" mudam de causa conforme X.
 * Casar só pelo nome da exceção NÃO vale: gerava falso positivo (ex.: erro do Quartz ligado a
 * artigo do FluigDS por ambos terem SQLException).
 */
import type { LogEvent } from "./log-parser";

export type CitationDoc = { title: string; url: string };

/** Uma linha de log citada na documentação oficial, com os artigos que a citam. */
export type LogCitation = {
  /** Nível como aparece no artigo (ERROR, WARN, INFO...) ou "CAUSED" para "Caused by:". */
  level: string;
  /** Texto da mensagem como está no artigo (encurtado), para exibir. */
  text: string;
  /** Mensagem normalizada (chave de comparação). */
  norm: string;
  /**
   * Pode ser comparada com linhas INFO do log: mensagem específica (>= 30 caracteres), com indício
   * de erro e citada fora de um despejo de log. Artigos costumam colar dezenas de linhas INFO normais só como contexto
   * (ex.: "Builder rodando sem o mobile"); ligar essas linhas ao artigo confundiria o analista.
   */
  infoOk: boolean;
  docs: CitationDoc[];
};

/** Linhas INFO do log que casaram com alguma citação (contadas durante a leitura). */
export type CitedInfoGroup = {
  /** `norm` da citação que casou. */
  norm: string;
  count: number;
  sample: string;
  category: string;
  firstLine: number;
  firstEpochMs: number;
  lastEpochMs: number;
};

export const MIN_EQUAL_CHARS = 20;
export const MIN_CONTAINED_CHARS = 30;
const MAX_TEXT_CHARS = 240;
const MAX_DOCS_PER_CITATION = 3;
/** Trecho com mais linhas INFO do que isso é um despejo de log colado no artigo. */
const MAX_INFO_LINES_OUTSIDE_DUMP = 3;
/**
 * Indício de erro na mensagem. Linha INFO só interessa quando é um erro gravado com nível INFO
 * (ex.: "SMTPSendFailedException: 554 ..."); "Starting server" e "up and running" aparecem em todo log.
 */
const ERROR_MARKER = /exception|error|erro\b|fail|falh|não foi possível|nao foi possivel|unable|could not|cannot|refused|denied|timeout|timed out|inválid|invalid/;

/** Thread com parênteses aninhados que o parser deixa na mensagem: "(Thread-11 (ActiveMQ-...)) texto". */
const THREAD_PREFIX = /^\((?:[^()]|\([^()]*\))*\)\s*/;

/** Mesma normalização da assinatura dos padrões (log-analysis.ts), sem a categoria, em minúsculas. */
export function normalizeLogMessage(message: string): string {
  return message
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "<uuid>")
    .replace(/\b0x[0-9a-fA-F]+\b/g, "<hex>")
    .replace(/\b\d[\d.,:]*\b/g, "<n>")
    .replace(/["'`][^"'`]*["'`]/g, "<str>")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    .replace(THREAD_PREFIX, "")
    .replace(/[\s.:;,…]+$/, "");
}

/**
 * Letras que descrevem o problema: fora dos marcadores (<n>, <str>...), dos nomes de exceção e de
 * "null". Evita citação que é só a exceção ("null: java.lang.NullPointerException"), que casaria
 * com qualquer erro do mesmo tipo.
 */
function substantiveLetters(norm: string): number {
  return norm
    .replace(/<(?:n|str|hex|uuid)>/g, " ")
    .replace(/[\w.$]*(?:exception|error)\b/g, " ")
    .replace(/\bnull\b/g, " ")
    .replace(/[^a-zà-ú]/g, "").length;
}
/** Mínimo de letras descritivas para uma citação entrar no índice. */
const MIN_SUBSTANTIVE_LETTERS = 12;


// Cabeçalho de linha de log dentro de um texto (pode vir emendado no meio da frase, sem quebra).
const HEAD_G =
  /(?:\d{4}-\d{2}-\d{2}[ T])?(?:\d{2}:\d{2}:\d{2}(?:[,.]\d{3})?\s+)?\b(ERROR|WARN|WARNING|SEVERE|FATAL|INFO)\s+\[([^\]\n]{1,200})\]\s+(?:\(([^)\n]{0,200})\)\s+)?/g;
const CAUSED_G = /Caused by:\s*([\w.$]+(?:Exception|Error)(?::[^\n]*)?)/g;
// Início de stack trace na mesma linha ("... at com.x.Y.z(Y.java:10)").
const STACK_TAIL = /\s+at [\w$.]+\([^)]*\)/;

/** Linhas de log citadas num texto: nível e mensagem (sem data, categoria e thread). */
export function extractLogLines(content: string): { level: string; message: string }[] {
  const out: { level: string; message: string }[] = [];
  const heads = [...content.matchAll(HEAD_G)];
  heads.forEach((m, i) => {
    const start = (m.index ?? 0) + m[0].length;
    const nextHead = i + 1 < heads.length ? (heads[i + 1].index ?? content.length) : content.length;
    const newline = content.indexOf("\n", start);
    const end = Math.min(nextHead, newline === -1 ? content.length : newline);
    let message = content.slice(start, end);
    const stack = STACK_TAIL.exec(message);
    if (stack) message = message.slice(0, stack.index);
    message = message.trim();
    // Linha de stack trace isolada ("at com.x...") não é mensagem.
    if (!message || /^at [\w$.]+\(/.test(message)) return;
    out.push({ level: m[1] === "WARNING" ? "WARN" : m[1] === "SEVERE" ? "ERROR" : m[1], message });
  });
  for (const m of content.matchAll(CAUSED_G)) {
    const message = m[1].trim();
    if (message) out.push({ level: "CAUSED", message });
  }
  return out;
}

/** Índice de citações a partir dos trechos da base (um artigo pode ter vários trechos). */
export function buildCitationIndex(chunks: { content: string; title: string | null; url: string }[]): LogCitation[] {
  const byNorm = new Map<string, LogCitation>();
  for (const chunk of chunks) {
    const lines = extractLogLines(chunk.content);
    const dump = lines.filter((l) => l.level === "INFO").length > MAX_INFO_LINES_OUTSIDE_DUMP;
    for (const { level, message } of lines) {
      const norm = normalizeLogMessage(message);
      if (norm.length < MIN_EQUAL_CHARS || substantiveLetters(norm) < MIN_SUBSTANTIVE_LETTERS) continue;
      let cit = byNorm.get(norm);
      if (!cit) {
        const text = message.replace(/\s+/g, " ").replace(THREAD_PREFIX, "").slice(0, MAX_TEXT_CHARS);
        cit = { level, text, norm, infoOk: false, docs: [] };
        byNorm.set(norm, cit);
      }
      if (!dump && norm.length >= MIN_CONTAINED_CHARS && ERROR_MARKER.test(norm)) cit.infoOk = true;
      if (cit.docs.length < MAX_DOCS_PER_CITATION && !cit.docs.some((d) => d.url === chunk.url)) {
        cit.docs.push({ title: (chunk.title ?? "Documentação oficial").slice(0, 200), url: chunk.url });
      }
    }
  }
  return [...byNorm.values()];
}

/**
 * A mensagem do log (já normalizada) corresponde à citação? `loose` libera a regra de
 * continuação (mensagem contida na citação), usada só para WARN/ERROR/FATAL.
 */
export function citationMatches(messageNorm: string, citationNorm: string, loose: boolean): boolean {
  if (messageNorm.length < MIN_EQUAL_CHARS) return false;
  if (messageNorm === citationNorm) return true;
  if (citationNorm.length >= MIN_CONTAINED_CHARS && messageNorm.includes(citationNorm)) return true;
  if (!loose) return false;
  return messageNorm.length >= MIN_CONTAINED_CHARS && citationNorm.includes(messageNorm);
}

/** Citações que correspondem a cada padrão de erro/aviso (assinatura -> citações). */
export function matchGroupsToCitations(
  groups: { signature: string; sample: string }[],
  citations: LogCitation[],
): Map<string, LogCitation[]> {
  const out = new Map<string, LogCitation[]>();
  if (citations.length === 0) return out;
  for (const g of groups) {
    const norm = normalizeLogMessage(g.sample);
    const hits = citations.filter((c) => citationMatches(norm, c.norm, true));
    if (hits.length > 0) out.set(g.signature, hits);
  }
  return out;
}

/** Maior sequência de letras (>= 5) da citação: filtro rápido antes de normalizar cada linha INFO. */
function anchorOf(norm: string): string | null {
  const words = norm.replace(/<(?:n|str|hex|uuid)>/g, " ").match(/[a-z]{5,}/g);
  if (!words) return null;
  return words.reduce((a, b) => (b.length > a.length ? b : a));
}

export type CitedInfoPartial = CitedInfoGroup[];

/**
 * Conta as linhas INFO que casam com as citações, durante a leitura (sem guardar eventos).
 * Para não pesar em logs de vários GB, cada linha passa antes por um filtro de palavras-âncora
 * (uma expressão regular só); a normalização roda apenas nas poucas linhas que passam.
 */
export function createInfoCitationMatcher(citationNorms: string[]) {
  const needles = [...new Set(citationNorms)].filter((n) => n.length >= MIN_EQUAL_CHARS);
  const anchors = [...new Set(needles.map(anchorOf).filter((a): a is string => a !== null))];
  const prefilter = anchors.length > 0 ? new RegExp(anchors.map((a) => a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "i") : null;
  const groups = new Map<string, CitedInfoGroup>();

  function add(g: CitedInfoGroup) {
    const cur = groups.get(g.norm);
    if (!cur) {
      groups.set(g.norm, { ...g });
      return;
    }
    cur.count += g.count;
    if (g.firstLine < cur.firstLine) {
      cur.firstLine = g.firstLine;
      cur.sample = g.sample;
      cur.category = g.category;
    }
    cur.firstEpochMs = Math.min(cur.firstEpochMs, g.firstEpochMs);
    cur.lastEpochMs = Math.max(cur.lastEpochMs, g.lastEpochMs);
  }

  return {
    feed(e: Pick<LogEvent, "level" | "message" | "category" | "line" | "epochMs">) {
      if (e.level !== "INFO" || !prefilter || !prefilter.test(e.message)) return;
      const norm = normalizeLogMessage(e.message);
      const hit = needles.find((n) => citationMatches(norm, n, false));
      if (!hit) return;
      add({
        norm: hit,
        count: 1,
        sample: e.message.slice(0, 300),
        category: e.category,
        firstLine: e.line,
        firstEpochMs: e.epochMs,
        lastEpochMs: e.epochMs,
      });
    },
    partial(): CitedInfoPartial {
      return [...groups.values()].map((g) => ({ ...g }));
    },
    absorb(part: CitedInfoPartial) {
      for (const g of part) add(g);
    },
    result(): CitedInfoGroup[] {
      return [...groups.values()].sort((a, b) => b.count - a.count || a.firstLine - b.firstLine);
    },
  };
}
