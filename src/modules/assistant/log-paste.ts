/**
 * A pergunta parece um trecho GRANDE de server.log? Nesse caso o Assistente sugere a tela de Análises,
 * que lê o arquivo inteiro no navegador (reinícios, lentidão, rastro da thread, busca no arquivo).
 * Trecho curto (uma linha de erro com o stack trace) continua bem-vindo aqui. Código puro.
 */
const LOG_LINE = /^\s*(?:\d{4}-\d{2}-\d{2}[ T])?\d{2}:\d{2}:\d{2}[,.]\d{3}\s+(?:TRACE|DEBUG|INFO|WARN|WARNING|ERROR|FATAL|SEVERE)\b/;
const STACK_LINE = /^\s*(?:at\s+[\w$.<>]+\(|Caused by:|\.\.\. \d+ more)/;

/** Linhas com cabeçalho de log (data/hora + nível) a partir das quais vale sugerir a análise. */
export const MANY_LOG_LINES = 8;
/** Linhas de stack trace a partir das quais vale sugerir a análise. */
export const MANY_STACK_LINES = 60;

export function looksLikeLargeLog(text: string): boolean {
  let log = 0;
  let stack = 0;
  for (const line of text.split("\n")) {
    if (LOG_LINE.test(line)) log++;
    else if (STACK_LINE.test(line)) stack++;
    if (log >= MANY_LOG_LINES || stack >= MANY_STACK_LINES) return true;
  }
  return false;
}
