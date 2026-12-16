/**
 * Lê um trecho do log (linhas ao redor de um evento) direto do arquivo que o usuário selecionou.
 * O arquivo nunca sai do navegador. A leitura é em streaming e para assim que passa da última
 * linha pedida, então não carrega o arquivo inteiro em memória.
 */

export type LineContext = {
  /** Número (1-based) da primeira linha devolvida. */
  startLine: number;
  lines: string[];
};

import { seekLine, type LineIndex } from "./line-index";
import { ChunkedLogParser, type LogEvent } from "./log-parser";

/** Teto de linhas de um único evento lido do arquivo (stack traces reais têm poucas centenas). */
const MAX_EVENT_LINES = 50_000;

/**
 * Lê do arquivo o evento que começa na linha `line`, com o mesmo parser da análise: chega idêntico
 * ao que foi contado (mensagem, stack trace completo, linhas de stderr juntadas). Devolve null se a
 * linha não começa um evento (arquivo diferente do analisado).
 */
export async function readEventAt(file: File, line: number, index?: LineIndex | null, signal?: AbortSignal): Promise<LogEvent | null> {
  const decoder = new TextDecoder("utf-8");
  const seek = index ? seekLine(index, line) : { byte: 0, line: 1 };
  const reader = (seek.byte > 0 ? file.slice(seek.byte) : file).stream().getReader();
  let current = seek.line;
  let carry = "";
  const box: { event: LogEvent | null } = { event: null };
  let fed = 0;
  const parser = new ChunkedLogParser(line, (e) => {
    box.event ??= e;
  });

  try {
    for (;;) {
      if (signal?.aborted) throw new DOMException("Leitura cancelada.", "AbortError");
      const { value, done } = await reader.read();
      if (done) break;
      carry += decoder.decode(value, { stream: true });
      let start = 0;
      let nl: number;
      while ((nl = carry.indexOf("\n", start)) >= 0) {
        const raw = carry.slice(start, nl + 1);
        start = nl + 1;
        if (current >= line) {
          parser.push(raw);
          fed++;
          // O evento termina quando o parser vê a linha que começa o próximo.
          if (box.event || fed >= MAX_EVENT_LINES) {
            if (!box.event) parser.finish();
            return checked(box.event, line);
          }
        }
        current++;
      }
      carry = carry.slice(start);
      // Antes do trecho, não acumula uma "linha" gigante sem quebra.
      if (current < line && carry.length > 1_000_000) carry = "";
    }
    if (carry && current >= line) parser.push(carry);
    parser.finish();
    return checked(box.event, line);
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

function checked(event: LogEvent | null, line: number): LogEvent | null {
  return event && event.line === line ? event : null;
}

const MAX_LINE_CHARS = 600;

/**
 * Linhas de `from` a `to` (1-based, inclusivas). A numeração é a mesma do analisador (quebra em \n).
 * Com `index` (montado na análise deste mesmo arquivo), começa a ler no ponto mais próximo da linha
 * em vez do início do arquivo.
 */
export async function readLineRange(
  file: File,
  from: number,
  to: number,
  signal?: AbortSignal,
  index?: LineIndex | null,
): Promise<LineContext> {
  const start = Math.max(1, from);
  const lines: string[] = [];
  const decoder = new TextDecoder("utf-8");
  const seek = index ? seekLine(index, start) : { byte: 0, line: 1 };
  const reader = (seek.byte > 0 ? file.slice(seek.byte) : file).stream().getReader();
  let current = seek.line;
  let carry = "";

  const take = (raw: string) => {
    if (current >= start && current <= to) {
      const clean = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
      lines.push(clean.length > MAX_LINE_CHARS ? `${clean.slice(0, MAX_LINE_CHARS)}…` : clean);
    }
    current++;
  };

  try {
    for (;;) {
      if (signal?.aborted) throw new DOMException("Leitura cancelada.", "AbortError");
      const { value, done } = await reader.read();
      if (done) break;
      carry += decoder.decode(value, { stream: true });
      let nl: number;
      while ((nl = carry.indexOf("\n")) >= 0) {
        take(carry.slice(0, nl));
        carry = carry.slice(nl + 1);
        if (current > to) return { startLine: start, lines };
      }
      // Evita acumular uma "linha" gigante sem quebra enquanto ainda não chegou ao trecho.
      if (carry.length > 1_000_000) carry = carry.slice(-MAX_LINE_CHARS);
    }
    if (carry && current <= to) take(carry);
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  return { startLine: start, lines };
}
