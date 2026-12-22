import type { FullSearchResult, SearchSpec } from "./full-search";
import { createIssueAccumulator } from "./known-issues";
import type { LineIndex } from "./line-index";
import { LINE_INDEX_STEP } from "./line-index";
import { createLogAggregator } from "./log-analysis";
import { createInfoCitationMatcher } from "./log-citations";
import { assumedLogDate, type LogEvent } from "./log-parser";
import { analyzeSegment, countNewlines, fetchEvents, findBoundary, type SegmentResult, type SegmentTask } from "./parallel-tasks";
import { selectRetained } from "./retention";
import { analyzeLogFile, type AnalysisOptions, type AnalysisResult, type Progress } from "./stream-reader";

/** Quem executa as tarefas: um conjunto de Web Workers no navegador, ou direto (testes). */
export type TaskRunner = {
  size: number;
  count(file: File, start: number, end: number): Promise<number>;
  analyze(file: File, task: SegmentTask, onBytes: (n: number) => void): Promise<SegmentResult>;
  fetch(file: File, lines: number[], index: LineIndex): Promise<LogEvent[]>;
  /** Busca num trecho (explorador e assistente). Opcional: runners de teste não precisam. */
  search?(
    file: File,
    specs: SearchSpec[],
    range: { start: number; end: number; startLine: number },
    opts: { maxHits: number; deadline?: number },
    onBytes: (n: number) => void,
  ): Promise<FullSearchResult>;
  close(): void;
};

/** Abaixo disso, dividir não compensa o custo de preparar os pedaços. */
export const PARALLEL_MIN_BYTES = 256 * 1024 * 1024;
/** Pedaços por processo: com mais pedaços que processos, quem termina antes pega o próximo. */
const SEGMENTS_PER_WORKER = 3;

/** Executa as tarefas no próprio processo (testes e ambientes sem Web Worker). */
export function inProcessRunner(size = 1): TaskRunner {
  return {
    size,
    count: (file, start, end) => countNewlines(file, start, end),
    analyze: (file, task, onBytes) => analyzeSegment(file, task, onBytes),
    fetch: (file, lines, index) => fetchEvents(file, lines, index),
    close: () => undefined,
  };
}

/** Processos disponíveis: um núcleo fica livre para a tela, até 8 no total. */
export function workerCount(): number {
  const nav = typeof navigator !== "undefined" ? (navigator as Navigator & { deviceMemory?: number }) : undefined;
  const cores = nav?.hardwareConcurrency || 2;
  // Cada worker usa ~150 MB durante a leitura. Com pouca RAM (o Chrome informa até 8 GB), usa menos.
  const memoryCap = nav?.deviceMemory !== undefined && nav.deviceMemory <= 4 ? 2 : 8;
  return Math.max(1, Math.min(memoryCap, cores - 1));
}

/** Executa `jobs` com no máximo `limit` ao mesmo tempo, devolvendo os resultados na ordem dos jobs. */
async function pool<T>(jobs: (() => Promise<T>)[], limit: number): Promise<T[]> {
  const out = new Array<T>(jobs.length);
  let next = 0;
  async function worker() {
    while (next < jobs.length) {
      const i = next++;
      out[i] = await jobs[i]();
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, jobs.length) }, worker));
  return out;
}

/** Divide o arquivo em trechos que começam em fronteiras de evento. */
export async function planSegments(file: File, segments: number): Promise<{ start: number; end: number }[]> {
  const cuts = [0];
  for (let i = 1; i < segments; i++) {
    const b = await findBoundary(file, Math.floor((file.size * i) / segments));
    if (b !== null && b > cuts[cuts.length - 1] && b < file.size) cuts.push(b);
  }
  return cuts.map((start, i) => ({ start, end: i + 1 < cuts.length ? cuts[i + 1] : file.size }));
}

/**
 * Análise dividida entre vários processos, com o mesmo resultado da leitura contínua
 * (analyzeLogFile): mesmas contagens, padrões, linha do tempo, reinícios, problemas, índice e
 * ocorrências. Etapas: (1) cortar o arquivo em fronteiras de evento; (2) contar as linhas de cada
 * trecho, para cada um começar na numeração certa; (3) analisar os trechos em paralelo; (4) juntar
 * na ordem do arquivo; (5) ler do arquivo os eventos da amostra do explorador.
 */
export async function analyzeLogFileParallel(
  file: File,
  runner: TaskRunner,
  onProgress?: (p: Progress) => void,
  signal?: AbortSignal,
  options: { minBytes?: number; segments?: number } & AnalysisOptions = {},
): Promise<AnalysisResult> {
  const minBytes = options.minBytes ?? PARALLEL_MIN_BYTES;
  const analysisOptions: AnalysisOptions = { citationNorms: options.citationNorms };
  if (runner.size < 2 && options.segments === undefined) return analyzeLogFile(file, onProgress, signal, analysisOptions);
  if (file.size < minBytes) return analyzeLogFile(file, onProgress, signal, analysisOptions);
  const citationNorms = options.citationNorms?.length ? options.citationNorms : undefined;

  const check = () => {
    if (signal?.aborted) throw new DOMException("Análise cancelada.", "AbortError");
  };

  const plan = await planSegments(file, options.segments ?? runner.size * SEGMENTS_PER_WORKER);
  check();

  // Linhas de cada trecho, para numerar o seguinte (o último não precisa).
  const counts = await pool(
    plan.slice(0, -1).map((s) => () => runner.count(file, s.start, s.end)),
    runner.size,
  );
  check();
  let line = 1;
  const tasks: SegmentTask[] = plan.map((s, i) => {
    const task: SegmentTask = { ...s, startLine: line, first: i === 0, ...(citationNorms ? { citationNorms } : {}) };
    if (i < counts.length) line += counts[i];
    return task;
  });

  let bytesRead = 0;
  let lastReport = 0;
  const report = (n: number) => {
    bytesRead += n;
    const now = Date.now();
    if (now - lastReport >= 100) {
      lastReport = now;
      onProgress?.({ bytesRead, total: file.size });
    }
  };
  const parts = await pool(
    tasks.map((t) => () => runner.analyze(file, t, report)),
    runner.size,
  );
  check();
  onProgress?.({ bytesRead: file.size, total: file.size });

  const aggregator = createLogAggregator();
  const issues = createIssueAccumulator();
  const cited = citationNorms ? createInfoCitationMatcher(citationNorms) : null;
  const offsets: number[] = [];
  for (const p of parts) {
    aggregator.absorb(p.agg);
    issues.absorb(p.issues);
    if (cited && p.cited) cited.absorb(p.cited);
    offsets.push(...p.index);
  }
  const lineIndex: LineIndex = { step: LINE_INDEX_STEP, offsets };
  const retained = selectRetained(parts.map((p) => p.retention));

  // Amostra do explorador: lida do arquivo pelo índice, dividida entre os processos.
  const chunk = Math.ceil(retained.lines.length / runner.size) || 1;
  const batches: number[][] = [];
  for (let i = 0; i < retained.lines.length; i += chunk) batches.push(retained.lines.slice(i, i + chunk));
  const fetched = await pool(
    batches.map((b) => () => runner.fetch(file, b, lineIndex)),
    runner.size,
  );
  check();

  return {
    summary: aggregator.result(),
    findings: issues.result(),
    slowOperations: issues.slowOperations(),
    slowAttention: issues.slowAttention(),
    fileName: file.name,
    fileSize: file.size,
    fileLastModified: file.lastModified,
    lineIndex,
    occurrences: aggregator.occurrences(),
    keptErrorEvents: fetched.flat(),
    truncatedEvents: retained.sampled,
    ...(cited ? { citedInfo: cited.result() } : {}),
    ...(parts.some((p) => p.timeOnlyEvents > 0) ? { assumedDate: assumedLogDate(file) } : {}),
  };
}
