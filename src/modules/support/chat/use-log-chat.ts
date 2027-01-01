"use client";

import { useCallback, useRef, useState } from "react";
import type { Source } from "@/modules/assistant/types";
import type { EvidencePackage } from "../evidence";
import { numberTerm, textTerm, type SearchTerm } from "../full-search";
import { runFullSearch } from "../full-search-parallel";
import { createWorkerRunner } from "../worker-runner";
import { buildLogChatContext, crashSignalTexts, requestIdsIn, searchPhrasesIn, searchRetained, type LogSearchSection } from "./context";
import { pickRuns, renderRun, renderTraceSection, runRange, traceRuns, traceTitle } from "./request-trace";
import { readLineRange } from "../context-reader";
import type { TermResult } from "../full-search";
import type { LineIndex } from "../line-index";
import type { LogChatEvent } from "./schemas";

export type ChatTurn = {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources: Source[];
  /** Falha ao gerar esta resposta (mostrada no lugar do texto). */
  error?: string;
  /** Etapa antes da resposta (ex.: procurando a solicitação no arquivo). */
  status?: string;
};

const MAX_HISTORY_TURNS = 10;
/** Tempo máximo lendo o arquivo por pergunta (logs de vários GB): depois, segue com o que achou. */
const SCAN_BUDGET_MS = 30_000;

/**
 * Números de solicitação e trechos de mensagem citados na pergunta, procurados no log numa leitura
 * só: no arquivo inteiro (no navegador, todos os níveis) quando ele está aberto; senão, nos erros e
 * avisos guardados pela análise.
 */
async function findInLog(
  question: string,
  pkg: EvidencePackage,
  file: File | null | undefined,
  signal: AbortSignal,
  onStatus: (text: string) => void,
): Promise<LogSearchSection[]> {
  const analysis = pkg.logAnalysis;
  if (!analysis) return [];
  const ids = requestIdsIn(question);
  const phrases = searchPhrasesIn(question);
  const signals = crashSignalTexts(question, {
    restarts: analysis.summary.availability.restarts.length,
    hasMemoryFinding: analysis.findings.some((f) => f.issue.id === "out-of-memory"),
  }).filter((t) => !phrases.some((p) => p.toLowerCase().includes(t.toLowerCase())));
  const terms: SearchTerm[] = [...ids.map(numberTerm), ...signals.map(textTerm), ...phrases.map(textTerm)];
  if (terms.length === 0) return [];
  // Arquivo diferente do analisado (outro tamanho): a numeração das linhas não bate.
  const usable = file && file.size === analysis.fileSize ? file : null;
  if (!usable) return searchRetained(analysis.keptErrorEvents, terms).map((result) => ({ result, source: "guardados" }));
  let last = -1;
  // Em paralelo (Web Workers) quando o arquivo é grande: a tela fica livre e logs de GB cabem no prazo.
  const res = await runFullSearch(usable, terms, {
    lineIndex: analysis.lineIndex ?? null,
    createRunner: () => createWorkerRunner(),
    signal,
    deadline: Date.now() + SCAN_BUDGET_MS,
    onProgress: (read, total) => {
      const pct = total ? Math.floor((read / total) * 100) : 0;
      if (pct !== last) {
        last = pct;
        onStatus(`Procurando no log inteiro (${terms.map((t) => `“${t.label.length > 40 ? `${t.label.slice(0, 40)}…` : t.label}”`).join(", ")})… ${pct}%`);
      }
    },
  });
  const readPercent = res.stoppedAtLine !== undefined ? Math.min(99, Math.floor((res.bytesRead / usable.size) * 100)) : undefined;
  const sections: LogSearchSection[] = res.terms.map((result) => ({ result, source: "arquivo", readPercent }));
  // Termo achado (solicitação, documento, dataset, usuário, trecho): lê do arquivo a execução inteira
  // na thread das ocorrências com erro (rastro). Até 2 por pergunta, números primeiro.
  const traced = sections
    .filter((s) => s.result.total > 0 && s.result.term.kind !== "nivel")
    .sort((a, b) => Number(b.result.term.kind === "numero") - Number(a.result.term.kind === "numero"))
    .slice(0, MAX_TRACES);
  for (const s of traced) {
    const label = traceTitle(s.result.term.kind, s.result.term.label, question);
    onStatus(`Montando o rastro de ${label}…`);
    try {
      s.trace = await requestTrace(usable, s.result, label, analysis.lineIndex ?? null, signal);
    } catch (e) {
      if ((e as Error).name === "AbortError") throw e;
      // Falha ao ler o trecho: segue com a amostra da busca.
    }
  }
  return sections;
}

const MAX_TRACES = 2;

/** Até duas execuções do termo (as com erro primeiro), lidas do arquivo e resumidas. */
async function requestTrace(file: File, r: TermResult, label: string, index: LineIndex | null, signal: AbortSignal): Promise<string> {
  const hits = [...r.hits, ...r.tail.filter((t) => !r.hits.some((h) => h.line === t.line))];
  const runs = traceRuns(hits);
  const picked = pickRuns(runs, 2);
  const per = Math.floor(TRACE_BUDGET / Math.max(1, picked.length));
  const rendered = [];
  for (const run of picked) {
    const { from, to } = runRange(run);
    const ctx = await readLineRange(file, from, to, signal, index);
    rendered.push({ run, ...renderRun(run, ctx.startLine, ctx.lines, per) });
  }
  return renderTraceSection(label, rendered, runs.length);
}

/** Espaço de cada rastro (o contexto reserva 16 mil para os dois). */
const TRACE_BUDGET = 7_500;

/**
 * Conversa com o assistente do log. O contexto (resumo da análise + eventos relacionados à pergunta
 * + linhas que citam a solicitação perguntada) é montado a cada pergunta no navegador; o histórico
 * fica só em memória desta aba.
 */
export function useLogChat() {
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [running, setRunning] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const stop = useCallback(() => abortRef.current?.abort(), []);
  const reset = useCallback(() => {
    abortRef.current?.abort();
    setTurns([]);
  }, []);

  const send = useCallback(
    async (question: string, pkg: EvidencePackage, file?: File | null) => {
      const text = question.trim();
      if (!text || running) return;

      const history = turns
        .filter((t) => t.content && !t.error)
        .slice(-MAX_HISTORY_TURNS)
        .map((t) => ({ role: t.role, content: t.content.slice(0, 6000) }));

      const botId = crypto.randomUUID();
      setTurns((prev) => [
        ...prev,
        { id: crypto.randomUUID(), role: "user", content: text, sources: [] },
        { id: botId, role: "assistant", content: "", sources: [] },
      ]);
      const patchBot = (patch: (t: ChatTurn) => ChatTurn) =>
        setTurns((prev) => prev.map((t) => (t.id === botId ? patch(t) : t)));

      setRunning(true);
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        let searches: LogSearchSection[] = [];
        try {
          searches = await findInLog(text, pkg, file, controller.signal, (status) => patchBot((t) => ({ ...t, status })));
        } catch (e) {
          if ((e as Error).name === "AbortError") throw e;
          // Arquivo ilegível (removido, permissão): segue sem a busca, como antes.
        }
        patchBot((t) => ({ ...t, status: undefined }));

        const res = await fetch("/api/support/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: text, history, context: buildLogChatContext(pkg, text, searches) }),
          signal: controller.signal,
        });
        const type = res.headers.get("content-type") ?? "";
        if (res.redirected || (!res.ok && !type.includes("json"))) {
          patchBot((t) => ({ ...t, error: "Sessão expirada. Recarregue a página e entre novamente." }));
          return;
        }
        if (!res.ok || !res.body) {
          const data = await res.json().catch(() => ({}));
          patchBot((t) => ({ ...t, error: data.error ?? "Não foi possível gerar a resposta." }));
          return;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        const handle = (event: LogChatEvent) => {
          if (event.type === "meta" || event.type === "done") patchBot((t) => ({ ...t, sources: event.sources }));
          else if (event.type === "delta") patchBot((t) => ({ ...t, content: t.content + event.text }));
          else if (event.type === "error") patchBot((t) => ({ ...t, error: event.message }));
        };
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let nl: number;
          while ((nl = buffer.indexOf("\n")) >= 0) {
            const line = buffer.slice(0, nl).trim();
            buffer = buffer.slice(nl + 1);
            if (line) handle(JSON.parse(line) as LogChatEvent);
          }
        }
      } catch (e) {
        if ((e as Error).name !== "AbortError") {
          patchBot((t) => ({ ...t, error: "Falha de comunicação com o servidor." }));
        } else {
          patchBot((t) => ({ ...t, status: undefined }));
        }
      } finally {
        setRunning(false);
        abortRef.current = null;
      }
    },
    [running, turns],
  );

  /** Refaz a última pergunta (descarta a resposta com erro e pergunta de novo). */
  const retry = useCallback(
    async (pkg: EvidencePackage, file?: File | null) => {
      const lastUser = [...turns].reverse().find((t) => t.role === "user");
      if (!lastUser || running) return;
      setTurns((prev) => prev.slice(0, -2));
      await send(lastUser.content, pkg, file);
    },
    [turns, running, send],
  );

  return { turns, running, send, retry, stop, reset };
}
