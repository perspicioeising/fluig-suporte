import type { SearchSpec } from "./full-search";
import type { LineIndex } from "./line-index";
import type { SegmentTask } from "./parallel-tasks";

/** Mensagens entre a tela e o Web Worker da análise de log. */
export type WorkerRequest =
  | { id: number; kind: "count"; file: File; start: number; end: number }
  | { id: number; kind: "analyze"; file: File; task: SegmentTask }
  | { id: number; kind: "fetch"; file: File; lines: number[]; index: LineIndex }
  | { id: number; kind: "search"; file: File; specs: SearchSpec[]; range: { start: number; end: number; startLine: number }; maxHits: number; deadline?: number };

export type WorkerResponse =
  | { id: number; kind: "progress"; bytes: number }
  | { id: number; kind: "done"; value: unknown }
  | { id: number; kind: "error"; message: string };
