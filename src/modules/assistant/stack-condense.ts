/**
 * Condensa um stack trace Java colado no Assistente para caber no limite da pergunta sem perder a causa.
 * Mantém: toda linha que não é frame (cabeçalho do erro, linhas de log, `Caused by:`, mensagens), o primeiro
 * frame de cada exceção (onde ela foi lançada) e os frames do produto (TOTVS, Fluig, Datasul, scripts do
 * cliente executados pelo Rhino). Remove: frames do servidor de aplicação e da JVM (JBoss, Undertow, WildFly,
 * reflexão...) e as linhas "... N more". Cada sequência removida vira uma linha só, com a contagem. Código puro.
 */
const FRAME = /^\s*at\s+\S/;
const MORE = /^\s*\.\.\.\s*\d+\s+(?:more|common frames omitted)\s*$/;
/** Frames que dizem respeito ao Fluig ou ao código do cliente: sempre ficam. */
const PRODUCT_FRAME =
  /^\s*at\s+(?:com\.totvs\.|com\.fluig\.|com\.datasul\.|br\.com\.totvs\.|org\.mozilla\.javascript\.gen\.|<?script)|\.js:\d+\)?\s*$/i;

export type CondensedStack = {
  text: string;
  /** Linhas de frame e "... N more" removidas. */
  removedLines: number;
  /** Quantidade de `Caused by:` preservadas. */
  causes: number;
};

/**
 * Condensa em dois níveis: primeiro mantém todos os frames do produto; se ainda passar de `maxChars`,
 * mantém só os primeiros `STRICT_PRODUCT_FRAMES` frames do produto de cada exceção.
 */
export function condenseStackTrace(text: string, maxChars = Infinity): CondensedStack {
  const loose = condense(text, Infinity);
  return loose.text.length <= maxChars ? loose : condense(text, STRICT_PRODUCT_FRAMES);
}
/** Frames do produto mantidos por exceção no nível estrito. */
export const STRICT_PRODUCT_FRAMES = 4;

function condense(text: string, productFramesPerBlock: number): CondensedStack {
  let productInBlock = 0;
  /** Frames já mantidos na exceção atual: o mesmo interceptador repetido não acrescenta nada. */
  const seen = new Set<string>();
  const out: string[] = [];
  let removedLines = 0;
  let causes = 0;
  let run = 0;
  let afterHeader = false;
  const flush = () => {
    if (run > 0) out.push(`\t... (${run} linha${run === 1 ? "" : "s"} do servidor de aplicação omitida${run === 1 ? "" : "s"})`);
    run = 0;
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+$/, "");
    if (MORE.test(line)) {
      run++;
      removedLines++;
      continue;
    }
    if (FRAME.test(line)) {
      const frame = line.trim();
      if (afterHeader || (PRODUCT_FRAME.test(line) && productInBlock < productFramesPerBlock && !seen.has(frame))) {
        seen.add(frame);
        if (!afterHeader) productInBlock++;
        flush();
        out.push(line);
      } else {
        run++;
        removedLines++;
      }
      afterHeader = false;
      continue;
    }
    flush();
    productInBlock = 0;
    seen.clear();
    if (/^\s*Caused by:/.test(line)) causes++;
    out.push(line);
    afterHeader = line.trim().length > 0;
  }
  flush();
  return { text: out.join("\n"), removedLines, causes };
}

/** O texto tem frames suficientes para valer condensar? */
export function hasStackFrames(text: string, min = 5): boolean {
  let n = 0;
  for (const line of text.split("\n")) if (FRAME.test(line) && ++n >= min) return true;
  return false;
}
