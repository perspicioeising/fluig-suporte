import { parseLogHead } from "@/modules/support/log-parser";
import { createMatcher, MAX_MATCHES, type LogLinkQuery, type LogMatch } from "./log-link";

const MAX_TEXT = 400;

/**
 * Procura a solicitação no server.log inteiro, lendo em streaming no navegador (o arquivo não sai
 * da máquina). Linhas de continuação (stack trace) herdam data e nível da linha de cabeçalho e
 * só entram quando citam a solicitação ou o processo. Para em MAX_MATCHES resultados.
 */
export async function scanLogForRequest(
  file: File,
  q: LogLinkQuery,
  onProgress?: (bytesRead: number, total: number) => void,
  signal?: AbortSignal,
  /** Para no horário indicado (epoch ms) e devolve o que achou até ali (`stoppedAtLine`). */
  deadline?: number,
): Promise<{ matches: LogMatch[]; truncated: boolean; stoppedAtLine?: number }> {
  const matcher = createMatcher(q);
  const matches: LogMatch[] = [];
  const decoder = new TextDecoder("utf-8");
  const reader = file.stream().getReader();
  let lineNo = 1;
  let carry = "";
  let bytes = 0;
  let head: ReturnType<typeof parseLogHead> = null;
  let truncated = false;

  const take = (raw: string) => {
    const text = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    const own = parseLogHead(text);
    if (own) head = own;
    // Continuação: não repete o "perto" para cada linha do stack trace.
    const hit = matcher.match(text, own ? head : null);
    if (hit) {
      matches.push({
        line: lineNo,
        epochMs: head?.epochMs ?? null,
        timestamp: head?.timestamp ?? null,
        level: head?.level ?? null,
        text: text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text,
        ...hit,
      });
    }
    lineNo++;
  };

  try {
    for (;;) {
      if (signal?.aborted) throw new DOMException("Busca cancelada.", "AbortError");
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      carry += decoder.decode(value, { stream: true });
      let nl: number;
      while ((nl = carry.indexOf("\n")) >= 0) {
        take(carry.slice(0, nl));
        carry = carry.slice(nl + 1);
        if (matches.length >= MAX_MATCHES) {
          truncated = true;
          break;
        }
      }
      onProgress?.(bytes, file.size);
      if (truncated) break;
      if (deadline !== undefined && Date.now() > deadline && bytes < file.size) {
        return { matches, truncated: true, stoppedAtLine: lineNo - 1 };
      }
    }
    if (!truncated) {
      carry += decoder.decode();
      if (carry) take(carry);
    }
  } finally {
    reader.cancel().catch(() => {});
  }
  return { matches, truncated };
}
