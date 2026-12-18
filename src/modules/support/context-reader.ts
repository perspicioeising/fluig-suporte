/**
 * Lê trechos do log (linhas ao redor de um evento, ou um evento inteiro) direto do arquivo que o
 * usuário selecionou. O arquivo nunca sai do navegador. A leitura é em janelas pequenas e para
 * assim que passa do que foi pedido, então não carrega o arquivo em memória.
 */
import { seekLine, type LineIndex } from "./line-index";
import { ChunkedLogParser, assumedLogDate, type LogEvent } from "./log-parser";

export type LineContext = {
  /** Número (1-based) da primeira linha devolvida. */
  startLine: number;
  lines: string[];
};

/** Teto de linhas de um único evento lido do arquivo (stack traces reais têm poucas centenas). */
const MAX_EVENT_LINES = 50_000;
const MAX_LINE_CHARS = 600;

/** Tamanho de cada janela lida do arquivo. */
const WINDOW_BYTES = 256 * 1024;

type WindowRead = { done: true; value?: undefined } | { done: false; value: Uint8Array };

/**
 * Lê o arquivo a partir de `start` em janelas de 256 KB, uma por vez. Nunca pede ao navegador o
 * resto do arquivo inteiro (`file.slice(start)`), o que reservava gigabytes para ler poucos KB.
 */
function windowedReader(file: File, start: number) {
  let pos = start;
  return {
    async read(): Promise<WindowRead> {
      if (pos >= file.size) return { done: true };
      const end = Math.min(file.size, pos + WINDOW_BYTES);
      const value = new Uint8Array(await file.slice(pos, end).arrayBuffer());
      pos = end;
      return { done: false, value };
    },
    cancel() {
      pos = file.size;
    },
  };
}

const aborted = (signal?: AbortSignal) => {
  if (signal?.aborted) throw new DOMException("Leitura cancelada.", "AbortError");
};

/**
 * Avança até o início da linha `target` contando "\n" nos BYTES, sem transformar em texto as linhas
 * do caminho (até 10 mil a partir do ponto do índice). Antes elas eram decodificadas: com milhares de
 * eventos lidos em vários workers, o texto descartado fazia a memória da aba saltar ~2 GB.
 * Devolve o resto da janela a partir da linha pedida, ou null se o arquivo terminar antes.
 */
async function skipToLine(reader: ReturnType<typeof windowedReader>, current: number, target: number, signal?: AbortSignal): Promise<Uint8Array | null> {
  if (current >= target) return new Uint8Array(0);
  for (;;) {
    aborted(signal);
    const r = await reader.read();
    if (r.done) return null;
    let i = 0;
    while (current < target) {
      const nl = r.value.indexOf(10, i);
      if (nl === -1) break;
      current++;
      i = nl + 1;
    }
    if (current >= target) return r.value.subarray(i);
  }
}

/**
 * Lê do arquivo o evento que começa na linha `line`, com o mesmo parser da análise: chega idêntico
 * ao que foi contado (mensagem, stack trace completo, linhas de stderr juntadas). Devolve null se a
 * linha não começa um evento (arquivo diferente do analisado).
 */
export async function readEventAt(file: File, line: number, index?: LineIndex | null, signal?: AbortSignal): Promise<LogEvent | null> {
  const seek = index ? seekLine(index, line) : { byte: 0, line: 1 };
  const reader = windowedReader(file, seek.byte);
  // O BOM só é descartado no início do arquivo, como na análise.
  const decoder = new TextDecoder("utf-8", { ignoreBOM: !(line === 1 && seek.byte === 0) });
  const box: { event: LogEvent | null } = { event: null };
  let fed = 0;
  const parser = new ChunkedLogParser(
    line,
    (e) => {
      box.event ??= e;
    },
    assumedLogDate(file),
  );

  try {
    let pending = await skipToLine(reader, seek.line, line, signal);
    if (pending === null) return null;
    let carry = "";
    for (;;) {
      aborted(signal);
      let chunk: Uint8Array;
      if (pending) {
        chunk = pending;
        pending = null;
      } else {
        const r = await reader.read();
        if (r.done) break;
        chunk = r.value;
      }
      carry += decoder.decode(chunk, { stream: true });
      let start = 0;
      let nl: number;
      while ((nl = carry.indexOf("\n", start)) >= 0) {
        parser.push(carry.slice(start, nl + 1));
        start = nl + 1;
        fed++;
        // O evento termina quando o parser vê a linha que começa o próximo.
        if (box.event || fed >= MAX_EVENT_LINES) {
          if (!box.event) parser.finish();
          return checked(box.event, line);
        }
      }
      carry = carry.slice(start);
    }
    carry += decoder.decode();
    if (carry) parser.push(carry);
    parser.finish();
    return checked(box.event, line);
  } finally {
    reader.cancel();
  }
}

function checked(event: LogEvent | null, line: number): LogEvent | null {
  return event && event.line === line ? event : null;
}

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
  const seek = index ? seekLine(index, start) : { byte: 0, line: 1 };
  const reader = windowedReader(file, seek.byte);
  const decoder = new TextDecoder("utf-8", { ignoreBOM: !(start === 1 && seek.byte === 0) });
  let current = start;
  let carry = "";

  const take = (raw: string) => {
    if (current >= start && current <= to) {
      const clean = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
      lines.push(clean.length > MAX_LINE_CHARS ? `${clean.slice(0, MAX_LINE_CHARS)}…` : clean);
    }
    current++;
  };

  try {
    let pending = await skipToLine(reader, seek.line, start, signal);
    if (pending === null) return { startLine: start, lines };
    for (;;) {
      aborted(signal);
      let chunk: Uint8Array;
      if (pending) {
        chunk = pending;
        pending = null;
      } else {
        const r = await reader.read();
        if (r.done) break;
        chunk = r.value;
      }
      carry += decoder.decode(chunk, { stream: true });
      let pos = 0;
      let nl: number;
      while ((nl = carry.indexOf("\n", pos)) >= 0) {
        take(carry.slice(pos, nl));
        pos = nl + 1;
        if (current > to) return { startLine: start, lines };
      }
      carry = carry.slice(pos);
      // Uma "linha" gigante sem quebra: guarda só o começo (a exibição corta em 600 caracteres).
      if (carry.length > 1_000_000) carry = carry.slice(0, MAX_LINE_CHARS * 2);
    }
    carry += decoder.decode();
    if (carry && current <= to) take(carry);
  } finally {
    reader.cancel();
  }
  return { startLine: start, lines };
}
