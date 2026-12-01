"use client";

import { useCallback, useRef, useState } from "react";
import type { Source } from "@/modules/assistant/types";
import type { EvidencePackage } from "../evidence";
import { buildLogChatContext } from "./context";
import type { LogChatEvent } from "./schemas";

export type ChatTurn = {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources: Source[];
  /** Falha ao gerar esta resposta (mostrada no lugar do texto). */
  error?: string;
};

const MAX_HISTORY_TURNS = 10;

/**
 * Conversa com o assistente do log. O contexto (resumo da análise + eventos relacionados à pergunta)
 * é montado a cada pergunta no navegador; o histórico fica só em memória desta aba.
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
    async (question: string, pkg: EvidencePackage) => {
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
        const res = await fetch("/api/support/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: text, history, context: buildLogChatContext(pkg, text) }),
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
    async (pkg: EvidencePackage) => {
      const lastUser = [...turns].reverse().find((t) => t.role === "user");
      if (!lastUser || running) return;
      setTurns((prev) => prev.slice(0, -2));
      await send(lastUser.content, pkg);
    },
    [turns, running, send],
  );

  return { turns, running, send, retry, stop, reset };
}
