/**
 * Cópia independente de um texto. No V8 (Chrome, Edge, Node), um trecho tirado de um texto maior
 * (slice, grupo de regex) continua apontando para o texto original. Na leitura do log, o original
 * é o bloco de ~64 KB lido do arquivo: guardar a mensagem de um erro guardava o bloco inteiro, e
 * guardar milhares de erros mantinha boa parte do arquivo na memória. Use em todo texto que a análise
 * guarda até o fim (amostras, eventos retidos, nomes de padrão). Textos curtos já são copiados pelo motor.
 */
export function detach(text: string): string {
  return text.length < 13 ? text : (JSON.parse(JSON.stringify(text)) as string);
}
