"use client";

import { ChunkedLogParser, type LogEvent } from "./log-parser";
import { createLogAnalyzer, type LogSummary } from "./log-analysis";
import { createRetainer } from "./retention";
import { createIssueAccumulator, type IssueFinding, type SlowOperation } from "./known-issues";

export type AnalysisResult = {
  summary: LogSummary;
  findings: IssueFinding[];
  /** Operações lentas detectadas (JSChronos "executou por N segundos"). */
  slowOperations: SlowOperation[];
  fileName: string;
  fileSize: number;
  /** Eventos retidos com detalhe: primeiras e últimas ocorrências de cada padrão (ver retention.ts). */
  keptErrorEvents: LogEvent[];
  /** True quando há padrões com mais ocorrências do que as retidas (o detalhe é uma amostra). */
  truncatedEvents: boolean;
};

export type Progress = { bytesRead: number; total: number };

/** Tamanho máximo de cada fatia processada de uma vez (ver o laço de leitura). */
const SLICE_BYTES = 1024 * 1024;
/** Tempo máximo de processamento contínuo antes de devolver o controle ao navegador. */
const YIELD_EVERY_MS = 40;

/**
 * Lê um arquivo de log em pedaços (sem carregar os GB na memória) e produz a análise.
 * O arquivo NUNCA sai do navegador; só o resultado agregado pode ser salvo depois.
 *
 * Usa um analisador incremental (createLogAnalyzer) que acumula apenas os agregados
 * evento a evento — sem guardar o array de eventos — para suportar arquivos de vários GB.
 */
export async function analyzeLogFile(
  file: File,
  onProgress?: (p: Progress) => void,
  signal?: AbortSignal,
): Promise<AnalysisResult> {
  const analyzer = createLogAnalyzer();
  const retainer = createRetainer();
  const issueAccumulator = createIssueAccumulator();

  const parser = new ChunkedLogParser(1, (e) => {
    analyzer.feed(e);
    if (e.level === "ERROR" || e.level === "FATAL" || e.level === "WARN") {
      issueAccumulator.feed(e);
      retainer.feed(e);
    }
  });

  const decoder = new TextDecoder("utf-8");
  const reader = file.stream().getReader();
  let bytesRead = 0;
  let lastYield = performance.now();

  try {
    for (;;) {
      if (signal?.aborted) throw new DOMException("Análise cancelada.", "AbortError");
      const { value, done } = await reader.read();
      if (done) break;
      // Um File montado em memória (ex.: log baixado e descompactado do servidor) pode entregar
      // pedaços de dezenas de MB de uma vez; processar isso de uma só vez trava a página
      // ("Página sem resposta"). Por isso o pedaço é fatiado e o controle volta ao navegador
      // sempre que uma fatia passa do orçamento de tempo.
      for (let offset = 0; offset < value.byteLength; offset += SLICE_BYTES) {
        const slice = value.subarray(offset, Math.min(offset + SLICE_BYTES, value.byteLength));
        parser.push(decoder.decode(slice, { stream: true }));
        bytesRead += slice.byteLength;
        if (performance.now() - lastYield >= YIELD_EVERY_MS) {
          onProgress?.({ bytesRead, total: file.size });
          await new Promise((r) => setTimeout(r, 0));
          lastYield = performance.now();
          if (signal?.aborted) throw new DOMException("Análise cancelada.", "AbortError");
        }
      }
      onProgress?.({ bytesRead, total: file.size });
    }
  } finally {
    reader.releaseLock();
  }
  parser.push(decoder.decode());
  parser.finish();

  return {
    summary: analyzer.result(),
    findings: issueAccumulator.result(),
    slowOperations: issueAccumulator.slowOperations(),
    fileName: file.name,
    fileSize: file.size,
    keptErrorEvents: retainer.events(),
    truncatedEvents: retainer.sampled(),
  };
}
