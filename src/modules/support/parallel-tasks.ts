/**
 * Tarefas da análise em paralelo, executadas em Web Workers (ou direto, nos testes). Cada trecho do
 * arquivo começa numa "fronteira de evento" (ver isEventBoundary): ali o parser começa do zero, então
 * ler o trecho isolado dá exatamente os mesmos eventos da leitura contínua.
 */
import { readEventAt } from "./context-reader";
import { createIssueAccumulator, type IssuePartial } from "./known-issues";
import { createLineIndexer, type LineIndex } from "./line-index";
import { createLogAggregator, signatureOf, type LogPartial } from "./log-analysis";
import { createInfoCitationMatcher, type CitedInfoPartial } from "./log-citations";
import { ChunkedLogParser, assumedLogDate, isEventBoundary, type LogEvent } from "./log-parser";
import { createRetentionCandidates, type RetentionPartial } from "./retention";

export type SegmentTask = {
  start: number;
  end: number;
  /** Número da primeira linha do trecho no arquivo inteiro. */
  startLine: number;
  /** Primeiro trecho do arquivo (só nele um BOM inicial é descartado, como na leitura contínua). */
  first: boolean;
  /** Mensagens citadas na documentação oficial, para contar as linhas INFO iguais (opcional). */
  citationNorms?: string[];
};

export type SegmentResult = {
  agg: LogPartial;
  issues: IssuePartial;
  retention: RetentionPartial;
  /** Posições do índice de linhas que caem neste trecho. */
  index: number[];
  /** Linhas INFO que casaram com citações (só quando a tarefa trouxe citationNorms). */
  cited?: CitedInfoPartial;
  /** Eventos do trecho cuja linha só tinha a hora (a data veio de assumedLogDate). */
  timeOnlyEvents: number;
};

type OnBytes = (bytes: number) => void;

async function eachChunk(file: File, start: number, end: number, onChunk: (bytes: Uint8Array) => void, signal?: AbortSignal) {
  const reader = file.slice(start, end).stream().getReader();
  try {
    for (;;) {
      if (signal?.aborted) throw new DOMException("Análise cancelada.", "AbortError");
      const { value, done } = await reader.read();
      if (done) break;
      onChunk(value);
    }
  } finally {
    reader.releaseLock();
  }
}

/** Quebras de linha ("\n") no trecho: dá o número da primeira linha de cada trecho seguinte. */
export async function countNewlines(file: File, start: number, end: number, signal?: AbortSignal): Promise<number> {
  let n = 0;
  await eachChunk(
    file,
    start,
    end,
    (bytes) => {
      for (let i = bytes.indexOf(10); i !== -1; i = bytes.indexOf(10, i + 1)) n++;
    },
    signal,
  );
  return n;
}

/** Analisa um trecho com os mesmos acumuladores da leitura contínua e devolve o estado para juntar. */
export async function analyzeSegment(file: File, task: SegmentTask, onBytes?: OnBytes, signal?: AbortSignal): Promise<SegmentResult> {
  const aggregator = createLogAggregator();
  const issues = createIssueAccumulator();
  const candidates = createRetentionCandidates();
  const indexer = createLineIndexer(undefined, task.start, task.startLine);
  const cited = task.citationNorms?.length ? createInfoCitationMatcher(task.citationNorms) : null;
  const parser = new ChunkedLogParser(task.startLine, (e: LogEvent) => {
    aggregator.feed(e);
    if (e.level === "ERROR" || e.level === "FATAL" || e.level === "WARN") {
      issues.feed(e);
      candidates.feed(e, signatureOf(e));
    } else if (e.level === "INFO") {
      issues.feedInfo(e);
      cited?.feed(e);
    }
  }, assumedLogDate(file));
  const decoder = new TextDecoder("utf-8", { ignoreBOM: !task.first });
  await eachChunk(
    file,
    task.start,
    task.end,
    (bytes) => {
      indexer.push(bytes);
      parser.push(decoder.decode(bytes, { stream: true }));
      onBytes?.(bytes.byteLength);
    },
    signal,
  );
  parser.push(decoder.decode());
  parser.finish();
  return {
    agg: aggregator.partial(),
    issues: issues.partial(),
    retention: candidates.partial(),
    index: indexer.result().offsets,
    ...(cited ? { cited: cited.partial() } : {}),
    timeOnlyEvents: parser.timeOnlyEvents,
  };
}

/** Lê do arquivo os eventos das linhas pedidas (a amostra escolhida), iguais aos da leitura contínua. */
export async function fetchEvents(file: File, lines: number[], index: LineIndex, signal?: AbortSignal): Promise<LogEvent[]> {
  const out: LogEvent[] = [];
  for (const line of lines) {
    const e = await readEventAt(file, line, index, signal);
    if (!e) throw new Error(`A linha ${line} não começa um evento.`);
    out.push(e);
  }
  return out;
}

const PROBE_BYTES = 256 * 1024;

/**
 * Primeira fronteira de evento a partir do byte `from` (início de uma linha que começa um evento
 * novo, nunca continuação de outro). Null se não houver até o fim do arquivo.
 */
export async function findBoundary(file: File, from: number): Promise<number | null> {
  // Sem saber se `from` cai no meio de uma linha, a busca começa na linha seguinte.
  let pos = from;
  let lineStart: number | null = from === 0 ? 0 : null;
  let carry = new Uint8Array(0);
  const decoder = new TextDecoder("utf-8", { ignoreBOM: true });
  while (pos < file.size) {
    const chunk = new Uint8Array(await file.slice(pos, Math.min(file.size, pos + PROBE_BYTES)).arrayBuffer());
    const buf = new Uint8Array(carry.length + chunk.length);
    buf.set(carry);
    buf.set(chunk, carry.length);
    const bufStart = pos - carry.length;
    let i = 0;
    for (let nl = buf.indexOf(10); nl !== -1; nl = buf.indexOf(10, i)) {
      if (lineStart !== null) {
        // Basta o começo da linha para reconhecer o cabeçalho (data, nível, categoria, thread).
        const head = decoder.decode(buf.subarray(i, Math.min(nl, i + 2048))).replace(/\r$/, "");
        if (isEventBoundary(head)) return lineStart;
      }
      i = nl + 1;
      lineStart = bufStart + i;
    }
    carry = buf.slice(i);
    pos += chunk.length;
  }
  if (lineStart !== null && carry.length > 0 && isEventBoundary(decoder.decode(carry.subarray(0, 2048)))) return lineStart;
  return null;
}
