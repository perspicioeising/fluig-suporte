"use client";

import { ChunkedLogParser, assumedLogDate, type LogEvent } from "./log-parser";
import { createLogAggregator, type LogSummary } from "./log-analysis";
import { createRetainer } from "./retention";
import { createIssueAccumulator, type IssueFinding, type SlowOperation } from "./known-issues";
import { createLineIndexer, type LineIndex } from "./line-index";
import { createInfoCitationMatcher, type CitedInfoGroup } from "./log-citations";

export type AnalysisResult = {
  summary: LogSummary;
  findings: IssueFinding[];
  /** Operações lentas detectadas (JSChronos "executou por N segundos"). */
  slowOperations: SlowOperation[];
  /** Datasets e customizações entre 5 e 30 s (atenção). Ausente em análises salvas antes. */
  slowAttention?: SlowOperation[];
  fileName: string;
  fileSize: number;
  /** Data de modificação do arquivo analisado (para conferir se o arquivo reaberto é o mesmo). */
  fileLastModified?: number;
  /** Posição de uma linha a cada 10 mil, para ler qualquer trecho sem percorrer o arquivo desde o início. */
  lineIndex?: LineIndex;
  /** Eventos retidos com detalhe: primeiras e últimas ocorrências de cada padrão (ver retention.ts). */
  keptErrorEvents: LogEvent[];
  /**
   * Linha de TODAS as ocorrências de cada padrão (assinatura -> linhas). Com o arquivo e o lineIndex,
   * qualquer ocorrência pode ser aberta, não só as retidas. Ausente em análises antigas.
   */
  occurrences?: Record<string, number[]>;
  /** True quando há padrões com mais ocorrências do que as retidas (o detalhe é uma amostra). */
  truncatedEvents: boolean;
  /**
   * Linhas INFO que repetem uma mensagem citada na documentação oficial (log-citations.ts).
   * Ausente em análises antigas ou quando o índice de citações não pôde ser carregado.
   */
  citedInfo?: CitedInfoGroup[];
  /**
   * Presente quando as linhas do log só têm a hora (padrão do WildFly com rotação diária): a data
   * usada (AAAA-MM-DD) veio do nome do arquivo ou da data de modificação, não do log.
   */
  assumedDate?: string;
};

/** Opções da análise: `citationNorms` são as mensagens citadas na documentação (para as linhas INFO). */
export type AnalysisOptions = { citationNorms?: string[] };

export type Progress = { bytesRead: number; total: number };

/** Intervalo máximo de trabalho contínuo antes de devolver o controle à tela (ms). */
const YIELD_EVERY_MS = 50;


/**
 * Lê um arquivo de log em pedaços e produz a análise, sem guardar os eventos: cada evento passa
 * pelos acumuladores (contagens, timeline, padrões, reinícios, problemas conhecidos) e é descartado.
 * A memória fica estável com o tamanho do arquivo (testado com 14 GB). Todos os eventos são
 * analisados; só o detalhe exibido no explorador é uma amostra por padrão (ver retention.ts).
 * O arquivo NUNCA sai do navegador; só o resultado agregado pode ser salvo depois.
 */
export async function analyzeLogFile(
  file: File,
  onProgress?: (p: Progress) => void,
  signal?: AbortSignal,
  options: AnalysisOptions = {},
): Promise<AnalysisResult> {
  const aggregator = createLogAggregator();
  const cited = options.citationNorms?.length ? createInfoCitationMatcher(options.citationNorms) : null;
  const retainer = createRetainer();
  const issueAccumulator = createIssueAccumulator();
  const lineIndexer = createLineIndexer();
  const assumedDate = assumedLogDate(file);

  const parser = new ChunkedLogParser(1, (e: LogEvent) => {
    aggregator.feed(e);
    if (e.level === "ERROR" || e.level === "FATAL" || e.level === "WARN") {
      issueAccumulator.feed(e);
      retainer.feed(e);
    } else if (e.level === "INFO") {
      // INFO: tempos do JSChronos e o fim da sincronização de dataset (operações lentas).
      issueAccumulator.feedInfo(e);
      cited?.feed(e);
    }
  }, assumedDate);

  const decoder = new TextDecoder("utf-8");
  const reader = file.stream().getReader();
  let bytesRead = 0;
  let lastYield = performance.now();

  try {
    for (;;) {
      if (signal?.aborted) throw new DOMException("Análise cancelada.", "AbortError");
      const { value, done } = await reader.read();
      if (done) break;
      bytesRead += value.byteLength;
      lineIndexer.push(value);
      parser.push(decoder.decode(value, { stream: true }));
      // Cede o controle ao navegador (pintar o progresso, aceitar o "Cancelar") por tempo de trabalho,
      // não a cada bloco: o setTimeout tem espera mínima de ~4 ms no navegador (~15 ms no Windows), e
      // um log de 14 GB tem ~220 mil blocos de 64 KB, o que somava de 15 a 50 minutos só de espera.
      if (performance.now() - lastYield >= YIELD_EVERY_MS) {
        onProgress?.({ bytesRead, total: file.size });
        await new Promise((r) => setTimeout(r, 0));
        lastYield = performance.now();
      }
    }
    // Último caractere multibyte que tenha ficado pela metade no fim do arquivo.
    parser.push(decoder.decode());
  } finally {
    reader.releaseLock();
  }
  parser.finish();
  onProgress?.({ bytesRead, total: file.size });

  const summary = aggregator.result();
  const findings = issueAccumulator.result();
  const slowOperations = issueAccumulator.slowOperations();

  return {
    summary,
    findings,
    slowOperations,
    slowAttention: issueAccumulator.slowAttention(),
    fileName: file.name,
    fileSize: file.size,
    fileLastModified: file.lastModified,
    lineIndex: lineIndexer.result(),
    occurrences: aggregator.occurrences(),
    keptErrorEvents: retainer.events(),
    truncatedEvents: retainer.sampled(),
    ...(cited ? { citedInfo: cited.result() } : {}),
    ...(parser.timeOnlyEvents > 0 ? { assumedDate } : {}),
  };
}
