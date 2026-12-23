"use client";

import type { FullSearchResult } from "./full-search";
import type { LineIndex } from "./line-index";
import type { LogEvent } from "./log-parser";
import { workerCount, type TaskRunner } from "./parallel-analysis";
import type { SegmentResult, SegmentTask } from "./parallel-tasks";
import type { WorkerRequest, WorkerResponse } from "./worker-protocol";

type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void; onProgress?: (bytes: number) => void };

/**
 * Worker compilado por scripts/build-log-worker.mjs (roda antes do build e do dev). No widget do
 * Fluig, o worker vem do contexto do widget (mesma origem do portal): a cola define o endereço em
 * window.HUBBLE_LOG_WORKER_URL antes de carregar o pacote.
 */
const logWorkerUrl = () => (globalThis as { HUBBLE_LOG_WORKER_URL?: string }).HUBBLE_LOG_WORKER_URL ?? "/workers/hubble-log-worker.js";

/**
 * Conjunto de Web Workers para a análise. Cada worker roda uma tarefa por vez (o coordenador não
 * manda mais tarefas do que workers). close() encerra todos (também ao cancelar).
 */
export function createWorkerRunner(size = workerCount()): TaskRunner | null {
  if (typeof Worker === "undefined") return null;
  const workers: Worker[] = [];
  const idle: Worker[] = [];
  const waiting: ((w: Worker) => void)[] = [];
  const pending = new Map<number, Pending>();
  let nextId = 1;
  let closed = false;

  try {
    for (let i = 0; i < size; i++) {
      const w = new Worker(logWorkerUrl(), { name: `hubble-log-${i + 1}` });
      w.onmessage = (ev: MessageEvent<WorkerResponse>) => {
        const msg = ev.data;
        const p = pending.get(msg.id);
        if (!p) return;
        if (msg.kind === "progress") p.onProgress?.(msg.bytes);
        else {
          pending.delete(msg.id);
          if (msg.kind === "done") p.resolve(msg.value);
          else p.reject(new Error(msg.message));
        }
      };
      w.onerror = (ev) => {
        // Falha do worker (ex.: sem memória): rejeita o que estava com ele.
        ev.preventDefault();
        for (const [id, p] of pending) {
          pending.delete(id);
          p.reject(new Error(ev.message || "Falha no processo de análise."));
        }
      };
      workers.push(w);
      idle.push(w);
    }
  } catch {
    for (const w of workers) w.terminate();
    return null;
  }

  function acquire(): Promise<Worker> {
    const w = idle.pop();
    return w ? Promise.resolve(w) : new Promise((resolve) => waiting.push(resolve));
  }
  function release(w: Worker) {
    const next = waiting.shift();
    if (next) next(w);
    else idle.push(w);
  }

  async function call<T>(build: (id: number) => WorkerRequest, onProgress?: (bytes: number) => void): Promise<T> {
    if (closed) throw new DOMException("Análise cancelada.", "AbortError");
    const w = await acquire();
    const id = nextId++;
    try {
      return (await new Promise<unknown>((resolve, reject) => {
        pending.set(id, { resolve, reject, onProgress });
        w.postMessage(build(id));
      })) as T;
    } finally {
      release(w);
    }
  }

  return {
    size,
    count: (file, start, end) => call<number>((id) => ({ id, kind: "count", file, start, end })),
    analyze: (file: File, task: SegmentTask, onBytes) => call<SegmentResult>((id) => ({ id, kind: "analyze", file, task }), onBytes),
    fetch: (file: File, lines: number[], index: LineIndex) => call<LogEvent[]>((id) => ({ id, kind: "fetch", file, lines, index })),
    search: (file, specs, range, opts, onBytes) =>
      call<FullSearchResult>((id) => ({ id, kind: "search", file, specs, range, maxHits: opts.maxHits, deadline: opts.deadline }), onBytes),
    close() {
      closed = true;
      for (const w of workers) w.terminate();
      for (const [id, p] of pending) {
        pending.delete(id);
        p.reject(new DOMException("Análise cancelada.", "AbortError"));
      }
    },
  };
}
