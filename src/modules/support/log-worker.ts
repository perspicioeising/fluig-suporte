/**
 * Web Worker da análise de log: executa as tarefas de parallel-tasks.ts fora da tela principal.
 * Recebe o File (o navegador compartilha o arquivo, sem copiar) e devolve só resultados agregados.
 */
import { searchRange } from "./full-search";
import { analyzeSegment, countNewlines, fetchEvents } from "./parallel-tasks";
import type { WorkerRequest, WorkerResponse } from "./worker-protocol";

const post = (message: WorkerResponse) => (self as unknown as { postMessage: (m: WorkerResponse) => void }).postMessage(message);

self.onmessage = async (ev: MessageEvent<WorkerRequest>) => {
  const req = ev.data;
  try {
    if (req.kind === "count") {
      post({ id: req.id, kind: "done", value: await countNewlines(req.file, req.start, req.end) });
    } else if (req.kind === "analyze") {
      // Progresso agrupado: uma mensagem a cada ~8 MB lidos, não por bloco.
      let pending = 0;
      const value = await analyzeSegment(req.file, req.task, (n) => {
        pending += n;
        if (pending >= 8 * 1024 * 1024) {
          post({ id: req.id, kind: "progress", bytes: pending });
          pending = 0;
        }
      });
      if (pending > 0) post({ id: req.id, kind: "progress", bytes: pending });
      post({ id: req.id, kind: "done", value });
    } else if (req.kind === "search") {
      // Busca no trecho (explorador e assistente do log); progresso a cada ~8 MB.
      let pending = 0;
      const value = await searchRange(req.file, req.specs, req.range, {
        maxHits: req.maxHits,
        deadline: req.deadline,
        onBytes: (n) => {
          pending += n;
          if (pending >= 8 * 1024 * 1024) {
            post({ id: req.id, kind: "progress", bytes: pending });
            pending = 0;
          }
        },
      });
      if (pending > 0) post({ id: req.id, kind: "progress", bytes: pending });
      // As funções de teste dos termos não atravessam: volta só o resultado.
      post({ id: req.id, kind: "done", value: { ...value, terms: value.terms.map((t) => ({ ...t, term: null })) } });
    } else {
      post({ id: req.id, kind: "done", value: await fetchEvents(req.file, req.lines, req.index) });
    }
  } catch (e) {
    post({ id: req.id, kind: "error", message: (e as Error)?.message ?? String(e) });
  }
};
