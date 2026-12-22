/**
 * Busca no arquivo inteiro em paralelo: divide o log pelas posições do índice de linhas (montado na
 * análise; cada posição é o início de uma linha com número conhecido), manda cada trecho para um Web
 * Worker e junta os resultados na ordem. A tela principal fica livre e o tempo cai com o número de
 * núcleos. Sem workers, sem índice ou com arquivo pequeno: leitura única (searchLogFile).
 */
import { mergeResults, searchLogFile, type FullSearchResult, type SearchTerm } from "./full-search";
import type { LineIndex } from "./line-index";
import type { TaskRunner } from "./parallel-analysis";

/** Abaixo disso, a leitura única é rápida o bastante (cerca de 1 s) e evita subir os workers. */
export const PARALLEL_SEARCH_MIN_BYTES = 64 * 1024 * 1024;
/** Trechos por worker: quem termina antes pega o próximo. */
const PARTS_PER_WORKER = 2;

/** Trechos [start, end) que começam no início de uma linha conhecida do índice. */
export function planSearchSegments(index: LineIndex, fileSize: number, parts: number): { start: number; end: number; startLine: number }[] {
  const n = index.offsets.length;
  if (n === 0 || parts <= 1) return [{ start: 0, end: fileSize, startLine: 1 }];
  const picks = [...new Set(Array.from({ length: parts }, (_, i) => Math.floor((i * n) / parts)))];
  return picks.map((k, i) => ({
    start: index.offsets[k],
    end: i + 1 < picks.length ? index.offsets[picks[i + 1]] : fileSize,
    startLine: k * index.step + 1,
  }));
}

export async function runFullSearch(
  file: File,
  terms: SearchTerm[],
  opts: {
    lineIndex?: LineIndex | null;
    /** Cria os workers (o chamador decide; null = sem workers). Fechados no fim da busca. */
    createRunner?: () => TaskRunner | null;
    maxHits?: number;
    signal?: AbortSignal;
    deadline?: number;
    onProgress?: (bytesRead: number, total: number) => void;
  } = {},
): Promise<FullSearchResult> {
  const maxHits = opts.maxHits ?? 2000;
  const single = () => searchLogFile(file, terms, { maxHits, signal: opts.signal, deadline: opts.deadline, onProgress: opts.onProgress });
  if (!opts.lineIndex || file.size < PARALLEL_SEARCH_MIN_BYTES || !opts.createRunner) return single();
  const runner = opts.createRunner();
  if (!runner?.search || runner.size < 2) {
    runner?.close();
    return single();
  }
  const search = runner.search;
  const onAbort = () => runner.close();
  opts.signal?.addEventListener("abort", onAbort);
  try {
    if (opts.signal?.aborted) throw new DOMException("Busca cancelada.", "AbortError");
    const plan = planSearchSegments(opts.lineIndex, file.size, runner.size * PARTS_PER_WORKER);
    let read = 0;
    const specs = terms.map((t) => t.spec);
    const parts = await Promise.all(
      plan.map((range) =>
        search(file, specs, range, { maxHits, deadline: opts.deadline }, (n) => {
          read += n;
          opts.onProgress?.(read, file.size);
        }),
      ),
    );
    return mergeResults(parts, terms, maxHits);
  } catch (e) {
    if (opts.signal?.aborted) throw new DOMException("Busca cancelada.", "AbortError");
    throw e;
  } finally {
    opts.signal?.removeEventListener("abort", onAbort);
    runner.close();
  }
}
