import type { LineIndex } from "./line-index";
import type { SegmentTask } from "./parallel-tasks";

/** Mensagens entre a tela e o Web Worker da análise de log. */
export type WorkerRequest =
  | { id: number; kind: "count"; file: File; start: number; end: number }
  | { id: number; kind: "analyze"; file: File; task: SegmentTask }
  | { id: number; kind: "fetch"; file: File; lines: number[]; index: LineIndex };

export type WorkerResponse =
  | { id: number; kind: "progress"; bytes: number }
  | { id: number; kind: "done"; value: unknown }
  | { id: number; kind: "error"; message: string };
