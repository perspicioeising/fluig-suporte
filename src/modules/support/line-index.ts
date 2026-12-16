/**
 * Índice de linhas do arquivo: a posição em bytes do início de uma linha a cada `step` linhas.
 * Montado durante a análise, contando "\n" nos bytes brutos (antes de decodificar). No UTF-8, o
 * byte 0x0A nunca aparece dentro de um caractere multibyte, então a contagem bate com a numeração
 * do analisador. Com ele, ler uma linha do fim de um log de 14 GB pula direto para o trecho certo,
 * em vez de ler o arquivo desde o começo. Para 77 milhões de linhas são ~7.700 números.
 */
export const LINE_INDEX_STEP = 10_000;

export type LineIndex = {
  step: number;
  /** offsets[i] = byte onde começa a linha i * step + 1 (offsets[0] = 0, a linha 1). */
  offsets: number[];
};

/**
 * `baseByte`/`baseLine`: para um trecho que começa no meio do arquivo (análise em paralelo), o byte
 * e o número da linha onde ele começa. As posições guardadas continuam sendo do arquivo inteiro.
 */
export function createLineIndexer(step = LINE_INDEX_STEP, baseByte = 0, baseLine = 1) {
  const offsets = baseLine === 1 ? [0] : [];
  let base = baseByte;
  let newlines = baseLine - 1;
  return {
    /** Bytes do arquivo, na ordem, sem pular nenhum. */
    push(bytes: Uint8Array) {
      for (let i = bytes.indexOf(10); i !== -1; i = bytes.indexOf(10, i + 1)) {
        newlines++;
        if (newlines % step === 0) offsets.push(base + i + 1);
      }
      base += bytes.byteLength;
    },
    result(): LineIndex {
      return { step, offsets };
    },
  };
}

/** Ponto de partida mais próximo (sem passar) da linha pedida: byte e número da linha nesse byte. */
export function seekLine(index: LineIndex, line: number): { byte: number; line: number } {
  const k = Math.max(0, Math.min(Math.floor((Math.max(1, line) - 1) / index.step), index.offsets.length - 1));
  return { byte: index.offsets[k], line: k * index.step + 1 };
}
