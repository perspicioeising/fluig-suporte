/**
 * Detecção de lacuna: a resposta diz que a documentação importada não tem a informação. Código puro
 * (testado). As frases seguem o que o prompt do assistente manda dizer nesses casos.
 */

/** "Não encontrei informação suficiente...": só no começo (uma ressalva no meio não é lacuna). */
const NO_INFO_RE =
  /n[ãa]o (encontrei|h[áa]|consta|achei)[^.\n]{0,40}informa[çc][ãa]o|informa[çc][ãa]o (suficiente|insuficiente)|a documenta[çc][ãa]o (oficial )?(importada |dispon[íi]vel )?n[ãa]o (traz|informa|cobre|menciona|descreve|detalha)/i;

/**
 * Regra 3 do prompt: quando falta um documento que deveria existir, a resposta diz que ele "não veio
 * no contexto desta consulta" e indica onde consultar. É lacuna da base em qualquer ponto da resposta.
 */
const MISSING_DOC_RE = /n[ãa]o (veio|est[áa]|consta|apareceu) no contexto|fora do contexto desta consulta/i;

export function looksLikeGap(answer: string, sourceCount: number): boolean {
  if (sourceCount === 0) return true;
  return NO_INFO_RE.test(answer.slice(0, 600)) || MISSING_DOC_RE.test(answer);
}
