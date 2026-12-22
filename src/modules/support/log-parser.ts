/**
 * Parser do server.log do Fluig (JBoss/WildFly). Função pura, sem I/O: recebe texto
 * (um pedaço ou o arquivo todo) e devolve eventos estruturados. Usado no navegador
 * (streaming) e nos testes.
 *
 * Formato de uma linha de evento:
 *   2026-07-09 08:12:19,659 INFO  [categoria] (thread) mensagem
 * ou, com o padrão do WildFly que grava só a hora (um arquivo por dia, rotação diária):
 *   08:12:19,659 INFO  [categoria] (thread) mensagem
 * Nesse caso a data vem de fora (assumedLogDate: nome do arquivo ou data de modificação).
 * Linhas sem esse prefixo (stack trace "\tat ...", "Caused by:", "... N more",
 * mensagens multilinha) pertencem ao evento anterior.
 */

export const LOG_LEVELS = ["ERROR", "FATAL", "WARN", "INFO", "DEBUG", "TRACE"] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export type LogEvent = {
  /** ISO 8601 em horário local do log (sem fuso; o log não informa offset). */
  timestamp: string;
  /** epoch ms (para ordenar e agrupar na timeline). */
  epochMs: number;
  level: LogLevel;
  /** Nível como está no arquivo, quando não é um dos LOG_LEVELS (ex.: "SEVERE", tratado como ERROR). */
  rawLevel?: string;
  category: string;
  thread: string;
  message: string;
  /** Linhas de continuação (stack trace etc.), sem o prefixo. */
  detail: string;
  /** Nº da primeira linha no arquivo (1-based), para localização. */
  line: number;
};

// 2026-07-09 08:12:19,659 INFO  [cat] (thread) msg   (ms com , ou .)
// A mensagem usa [\s\S]* e não .*: o "." do JavaScript não aceita \r, U+2028 nem U+2029, e o Fluig
// grava caminhos como "C:\Users\rodrigo" com o "\r" virando um retorno de carro real no meio da
// linha. Com ".*", a linha inteira deixava de ser um evento e ia parar no detalhe do evento anterior.
const HEAD = /^(?:(\d{4})-(\d{2})-(\d{2}) )?(\d{2}):(\d{2}):(\d{2})[,.](\d{3})\s+([A-Z]+)\s+\[([^\]]*)\]\s+(?:\(([^)]*)\)\s+)?([\s\S]*)$/;

/**
 * Níveis do java.util.logging que aparecem no server.log (bibliotecas como PDFBox, CXF e JavaMail
 * usam esse padrão). Antes caíam como INFO: um SEVERE não aparecia como erro, não formava padrão
 * nem passava pela detecção de problemas conhecidos. O rótulo original fica em `rawLevel`.
 */
const LEVEL_ALIASES: Record<string, LogLevel> = {
  SEVERE: "ERROR",
  WARNING: "WARN",
  CONFIG: "INFO",
  FINE: "DEBUG",
  FINER: "TRACE",
  FINEST: "TRACE",
};

function toLevel(raw: string): LogLevel {
  const up = raw.toUpperCase();
  if ((LOG_LEVELS as readonly string[]).includes(up)) return up as LogLevel;
  return LEVEL_ALIASES[up] ?? "INFO";
}

/** Rótulo como está no arquivo, quando difere do nível usado na análise (ex.: SEVERE → ERROR). */
function rawLevelOf(raw: string, level: LogLevel): { rawLevel?: string } {
  return raw === level ? {} : { rawLevel: raw };
}

/** Converte os grupos de data em epoch ms (tratado como UTC: comparações relativas são o que importa). */
function epochOf(y: string, mo: string, d: string, h: string, mi: string, s: string, ms: string): number {
  return Date.UTC(+y, +mo - 1, +d, +h, +mi, +s, +ms);
}

/** Data usada quando o log não informa nenhuma (só nos testes e chamadas sem arquivo). */
export const NO_DATE = "1970-01-01";
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Data das linhas que só têm a hora. O WildFly com rotação diária grava um arquivo por dia e põe a
 * data no nome do arquivo rotacionado (server.log.2026-12-16); o arquivo do dia corrente não tem
 * data no nome, e aí vale a data de modificação (a da última linha gravada), no fuso do navegador.
 */
export function assumedLogDate(file: { name: string; lastModified: number }): string {
  const m = /(20\d{2})-?(0[1-9]|1[0-2])-?(0[1-9]|[12]\d|3[01])/.exec(file.name);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(file.lastModified);
  if (Number.isNaN(d.getTime())) return NO_DATE;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Ano, mês e dia da linha, ou da data assumida quando a linha só tem a hora. */
function dateOf(m: RegExpExecArray, assumed: string): [string, string, string] {
  if (m[1]) return [m[1], m[2], m[3]];
  const [y, mo, d] = (ISO_DATE.test(assumed) ? assumed : NO_DATE).split("-");
  return [y, mo, d];
}

/** Cabeçalho de uma linha de log (data, nível), ou null se a linha é continuação. */
export function parseLogHead(line: string, assumedDate = NO_DATE): { timestamp: string; epochMs: number; level: LogLevel } | null {
  const m = HEAD.exec(line);
  if (!m) return null;
  const [y, mo, d] = dateOf(m, assumedDate);
  return {
    timestamp: `${y}-${mo}-${d}T${m[4]}:${m[5]}:${m[6]}.${m[7]}`,
    epochMs: epochOf(y, mo, d, m[4], m[5], m[6], m[7]),
    level: toLevel(m[8]),
  };
}

/** Como parseLogHead, com a categoria e a thread (busca no arquivo inteiro). */
export function parseLogHeadFull(
  line: string,
  assumedDate = NO_DATE,
): { timestamp: string; epochMs: number; level: LogLevel; category: string; thread: string; message: string } | null {
  const m = HEAD.exec(line);
  if (!m) return null;
  const [y, mo, d] = dateOf(m, assumedDate);
  // Thread com parênteses dentro ("Thread-7754 (ActiveMQ-client-global-threads)"): o HEAD não pega.
  let thread = m[10] ?? "";
  let message = m[11] ?? "";
  if (!thread && message.startsWith("(")) {
    let depth = 0;
    for (let i = 0; i < message.length && i < 300; i++) {
      if (message[i] === "(") depth++;
      else if (message[i] === ")" && --depth === 0) {
        thread = message.slice(1, i);
        message = message.slice(i + 1).trimStart();
        break;
      }
    }
  }
  return {
    timestamp: `${y}-${mo}-${d}T${m[4]}:${m[5]}:${m[6]}.${m[7]}`,
    epochMs: epochOf(y, mo, d, m[4], m[5], m[6], m[7]),
    level: toLevel(m[8]),
    category: m[9] ?? "",
    thread,
    message,
  };
}

export type ParseResult = {
  events: LogEvent[];
  /** Linhas de continuação antes do primeiro evento (arquivo começando no meio). */
  leadingOrphans: string[];
};

/**
 * Interpreta texto de log. `startLine` permite numerar corretamente quando se processa
 * em pedaços. Retorna também um "parser incremental" via parseLogChunked para streaming.
 */
export function parseLog(text: string, startLine = 1): ParseResult {
  const parser = new ChunkedLogParser(startLine);
  parser.push(text);
  const events = parser.finish();
  return { events, leadingOrphans: parser.leadingOrphans };
}

/**
 * Parser incremental para streaming: alimente com `push(chunk)` (pedaços de texto que
 * podem cortar linhas no meio) e chame `finish()` no fim. Mantém na memória só o evento
 * aberto no momento, não o arquivo inteiro.
 */
const STDERR_CONTINUATION = /^\s*(?:at\s|Caused by:|\.\.\.\s*\d+\s+(?:more|common frames)|Suppressed:)/;

/**
 * A linha começa um evento novo, qualquer que seja a linha anterior? Vale para todo cabeçalho, menos
 * o de uma linha de stack trace do [stderr] (que pode ser juntada ao erro anterior da mesma thread).
 * Nessas fronteiras a análise em paralelo divide o arquivo: o parser começa do zero ali, como na
 * leitura contínua.
 */
export function isEventBoundary(line: string): boolean {
  const m = HEAD.exec(line);
  if (!m) return false;
  return !((m[9] ?? "") === "stderr" && STDERR_CONTINUATION.test(m[11] ?? ""));
}

export class ChunkedLogParser {
  private buffer = "";
  private current: LogEvent | null = null;
  private lineNo: number;
  readonly leadingOrphans: string[] = [];
  private sawFirstEvent = false;
  private emitted: LogEvent[] = [];
  private onEvent?: (e: LogEvent) => void;
  private assumedDate: string;
  /** Eventos cuja linha só tinha a hora (a data veio de `assumedDate`). */
  timeOnlyEvents = 0;

  constructor(startLine = 1, onEvent?: (e: LogEvent) => void, assumedDate = NO_DATE) {
    this.lineNo = startLine;
    this.onEvent = onEvent;
    this.assumedDate = assumedDate;
  }

  push(chunk: string): void {
    this.buffer += chunk;
    let nl: number;
    while ((nl = this.buffer.indexOf("\n")) >= 0) {
      const line = this.buffer.slice(0, nl).replace(/\r$/, "");
      this.buffer = this.buffer.slice(nl + 1);
      this.consume(line, this.lineNo);
      this.lineNo++;
    }
  }

  private consume(line: string, lineNo: number): void {
    const m = HEAD.exec(line);
    // Stack trace impresso no stderr: o WildFly grava cada linha como um ERROR [stderr] separado.
    // Junta as linhas de continuação ("at ...", "Caused by", "... N more") ao evento anterior da
    // mesma thread, para um único erro não virar dezenas.
    if (m && this.current && (m[9] ?? "") === "stderr" && this.current.category === "stderr" && (m[10] ?? "") === this.current.thread && STDERR_CONTINUATION.test(m[11] ?? "")) {
      this.current.detail += (this.current.detail ? "\n" : "") + (m[11] ?? "");
      return;
    }
    if (m) {
      this.flush();
      this.sawFirstEvent = true;
      const level = toLevel(m[8]);
      const [y, mo, d] = dateOf(m, this.assumedDate);
      if (!m[1]) this.timeOnlyEvents++;
      this.current = {
        timestamp: `${y}-${mo}-${d}T${m[4]}:${m[5]}:${m[6]}.${m[7]}`,
        epochMs: epochOf(y, mo, d, m[4], m[5], m[6], m[7]),
        level,
        ...rawLevelOf(m[8], level),
        category: m[9] ?? "",
        thread: m[10] ?? "",
        message: m[11] ?? "",
        detail: "",
        line: lineNo,
      };
    } else if (this.current) {
      this.current.detail += (this.current.detail ? "\n" : "") + line;
    } else if (!this.sawFirstEvent && line.trim()) {
      this.leadingOrphans.push(line);
    }
  }

  private flush(): void {
    if (!this.current) return;
    this.current.detail = this.current.detail.replace(/\s+$/, "");
    if (this.onEvent) this.onEvent(this.current);
    else this.emitted.push(this.current);
    this.current = null;
  }

  /** Processa o resto do buffer (última linha sem \n) e devolve os eventos acumulados. */
  finish(): LogEvent[] {
    if (this.buffer.length) {
      this.consume(this.buffer.replace(/\r$/, ""), this.lineNo);
      this.buffer = "";
    }
    this.flush();
    return this.emitted;
  }
}
