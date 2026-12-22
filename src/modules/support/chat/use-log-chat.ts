"use client";

import { useCallback, useRef, useState } from "react";
import type { Source } from "@/modules/assistant/types";
import { matchRetainedEvents, type LogLinkQuery, type LogMatch } from "@/modules/inspector/log-link";
import { scanLogForRequest } from "@/modules/inspector/log-link-scan";
import type { EvidencePackage } from "../evidence";
import { buildLogChatContext, requestIdsIn, type RequestLogHits } from "./context";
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

const toLines = (matches: LogMatch[]) => matches.map((m) => ({ line: m.line, timestamp: m.timestamp, level: m.level, text: m.text }));

/**
 * Solicitações citadas na pergunta, procuradas no log: no arquivo inteiro (no navegador, todos os
 * níveis) quando ele está aberto; senão, nos erros e avisos guardados pela análise.
 */
async function findRequests(
  question: string,
  pkg: EvidencePackage,
  file: File | null | undefined,
  signal: AbortSignal,
  onStatus: (text: string) => void,
): Promise<RequestLogHits[]> {
  const ids = requestIdsIn(question);
  const analysis = pkg.logAnalysis;
  if (ids.length === 0 || !analysis) return [];
  // Arquivo diferente do analisado (outro tamanho): a numeração das linhas não bate.
  const usable = file && file.size === analysis.fileSize ? file : null;
  const out: RequestLogHits[] = [];
  const deadline = Date.now() + SCAN_BUDGET_MS;
  for (const id of ids) {
    const q: LogLinkQuery = { requestId: id, processId: null, movements: [] };
    if (!usable) {
      out.push({ id, lines: toLines(matchRetainedEvents(analysis.keptErrorEvents, q)), source: "guardados", truncated: false });
      continue;
    }
    let last = -1;
    const res = await scanLogForRequest(
      usable,
      q,
      (read, total) => {
        const pct = total ? Math.floor((read / total) * 100) : 0;
        if (pct !== last) {
          last = pct;
          onStatus(`Procurando a solicitação ${id} no log inteiro… ${pct}%`);
        }
      },
      signal,
      deadline,
    );
    out.push({ id, lines: toLines(res.matches), source: "arquivo", truncated: res.truncated, stoppedAtLine: res.stoppedAtLine });
  }
  return out;
}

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
        let requests: RequestLogHits[] = [];
        try {
          requests = await findRequests(text, pkg, file, controller.signal, (status) => patchBot((t) => ({ ...t, status })));
        } catch (e) {
          if ((e as Error).name === "AbortError") throw e;
          // Arquivo ilegível (removido, permissão): segue sem a busca, como antes.
        }
        patchBot((t) => ({ ...t, status: undefined }));

        const res = await fetch("/api/support/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: text, history, context: buildLogChatContext(pkg, text, requests) }),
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
