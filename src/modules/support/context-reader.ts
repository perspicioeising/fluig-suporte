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

const MAX_LINE_CHARS = 600;

/** Linhas de `from` a `to` (1-based, inclusivas). A numeração é a mesma do analisador (quebra em \n). */
export async function readLineRange(file: File, from: number, to: number, signal?: AbortSignal): Promise<LineContext> {
  const start = Math.max(1, from);
  const lines: string[] = [];
  const decoder = new TextDecoder("utf-8");
  const reader = file.stream().getReader();
  let current = 1;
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
