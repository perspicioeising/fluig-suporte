/**
 * Junta os resultados da busca por palavras-chave (Postgres) e da busca semântica (LYNN) sem
 * repetir documento. Função pura, testada em tests/merge-sources.test.ts.
 *
 * Ordem: reforços do catálogo primeiro (até deixar vagas reservadas para a semântica); depois
 * alterna semântica e palavra-chave, para nenhuma das duas buscas tomar todas as vagas.
 */
export type MergeRow = { id: string; url: string };

/** Vagas garantidas para a busca semântica quando ela traz resultados. */
export const SEMANTIC_RESERVED = 3;

export function mergeSources<T extends MergeRow>(input: { boosted: T[]; keyword: T[]; semantic: T[]; max: number }): T[] {
  const reserved = Math.min(SEMANTIC_RESERVED, new Set(input.semantic.map((r) => r.url)).size);
  const boostedCap = Math.max(0, input.max - reserved);
  const out: T[] = [];
  const seenIds = new Set<string>();
  const urlCount = new Map<string, number>();
  // Mesmo documento pode aparecer com trechos diferentes; a semântica não repete documento já citado.
  const push = (row: T, allowSameUrl: boolean) => {
    if (out.length >= input.max || seenIds.has(row.id)) return;
    if (!allowSameUrl && urlCount.has(row.url)) return;
    seenIds.add(row.id);
    urlCount.set(row.url, (urlCount.get(row.url) ?? 0) + 1);
    out.push(row);
  };
  for (const row of input.boosted) if (out.length < boostedCap) push(row, true);
  const longest = Math.max(input.keyword.length, input.semantic.length);
  for (let i = 0; i < longest && out.length < input.max; i++) {
    if (input.semantic[i]) push(input.semantic[i], false);
    if (input.keyword[i]) push(input.keyword[i], true);
  }
  return out;
}

/** Tira o cabeçalho que o Fluig Hubble põe no arquivo enviado ao LYNN ("# título" e "Fonte: url"). */
export function stripKbHeader(text: string): string {
  return text.replace(/^#[^\n]*\n+(?:Fonte: \S+\n+)?/, "").trim();
}
