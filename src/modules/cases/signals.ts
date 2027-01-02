/**
 * Sinais de log dentro do ticket: linhas com prefixo (ERROR [categoria]), "Caused by:" e mensagens
 * citadas sem prefixo. Usa as MESMAS funções do índice de citações da documentação
 * (support/log-citations.ts), então um erro do server.log e o mesmo erro colado num ticket geram
 * a mesma assinatura normalizada. Código puro.
 */
import { extractLogLines, extractQuotedMessages, normalizeLogMessage } from "@/modules/support/log-citations";
import { cleanStoredNorm } from "./signal-match";
import type { LogSignal, TicketComment } from "./types";

/** Mínimo de caracteres da mensagem normalizada para valer como assinatura (evita "erro"). */
const MIN_NORM = 24;
/** Exceção solta ("java.lang.NullPointerException") casaria com qualquer erro do tipo: só entra com texto. */
const ONLY_EXCEPTION = /^[\w.$]+(?:exception|error)$/;

export function logSignalsOf(comments: TicketComment[]): LogSignal[] {
  const out: LogSignal[] = [];
  const seen = new Set<string>();
  for (const c of comments) {
    const lines = extractLogLines(c.body);
    const quoted = extractQuotedMessages(c.body).map((message) => ({ level: "MSG", message }));
    for (const { level, message } of [...lines, ...quoted]) {
      if (level === "INFO") continue;
      // Sem restos de HTML do ticket ("&nbsp;"): o server.log não tem entidades.
      const norm = cleanStoredNorm(normalizeLogMessage(message));
      if (norm.length < MIN_NORM || ONLY_EXCEPTION.test(norm)) continue;
      // Duplicatas que só mudam espaço/pontuação, ou uma contida na outra, contam uma vez.
      const tight = norm
        .replace(/^caused by:\s*/, "")
        .replace(/<str>/g, "")
        .replace(/[^a-z0-9<>]+/g, "");
      if ([...seen].some((s) => s.includes(tight) || tight.includes(s))) continue;
      seen.add(tight);
      out.push({ level, message: message.replace(/\s+/g, " ").slice(0, 300), norm, commentId: c.id });
    }
  }
  return out;
}

/** Há stack trace ou linha de erro no texto (indício forte de "erro", não "dúvida"). */
export function hasErrorEvidence(text: string): boolean {
  return /\b(?:ERROR|FATAL|SEVERE)\s+\[|Caused by:|\bat [\w$.]+\([\w$]+\.java:\d+\)|\b[\w.]+(?:Exception|Error)\b|\bHTTP\s*(?:4|5)\d\d\b|stack ?trace/i.test(text);
}
