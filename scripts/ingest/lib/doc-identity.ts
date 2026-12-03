/**
 * Identidade dos documentos da base de conhecimento quando a URL muda.
 *
 * Na Central de Atendimento e no TDN cada página tem a própria fonte (`central-<id do artigo>`,
 * `tdn-<pageId>`), que não muda. A URL pode mudar (na Central ela inclui o título do artigo).
 * Nessas fontes o documento é identificado pela fonte + fragmento da URL (#introducao separa a
 * introdução de uma página SOAP), e não pela URL inteira: URL nova atualiza o mesmo registro em
 * vez de criar outro. Nas demais fontes (várias páginas numa fonte só) a URL continua sendo a chave.
 *
 * Funções puras, sem banco: testadas em tests/doc-identity.test.ts.
 */

/** Fontes com uma página por fonte, em que a fonte identifica o documento. */
export function isPerPageSource(sourceSlug: string): boolean {
  return /^(central|tdn)-/.test(sourceSlug);
}

/** Fragmento da URL ("" quando não há). */
export function urlFragment(url: string): string {
  const i = url.indexOf("#");
  return i < 0 ? "" : url.slice(i + 1);
}

export type DocumentMatch = {
  /** Registro a manter e atualizar (null: não existe, gravar novo). */
  keepId: string | null;
  /** URL antiga do registro mantido, quando muda (para o relatório). */
  previousUrl: string | null;
  /** Duplicatas do mesmo documento a apagar (os trechos saem em cascata). */
  deleteIds: string[];
};

/**
 * Decide o que fazer com os documentos já gravados de uma fonte por página ao gravar `url`.
 * Prefere o registro com a mesma URL; senão, o primeiro com o mesmo fragmento. Os demais com o
 * mesmo fragmento são duplicatas deixadas por URLs antigas.
 */
export function planDocumentMatch(existing: { id: string; url: string }[], url: string): DocumentMatch {
  const fragment = urlFragment(url);
  const same = existing.filter((d) => urlFragment(d.url) === fragment);
  if (same.length === 0) return { keepId: null, previousUrl: null, deleteIds: [] };
  const keep = same.find((d) => d.url === url) ?? same[0];
  return {
    keepId: keep.id,
    previousUrl: keep.url === url ? null : keep.url,
    deleteIds: same.filter((d) => d.id !== keep.id).map((d) => d.id),
  };
}

/** Acima desta fração, a remoção de artigos sumidos é suspensa (provável falha na listagem). */
export const MAX_STALE_RATIO = 0.2;

/**
 * Fontes da Central que não vieram na listagem completa (artigo removido ou despublicado).
 * Se a lista parecer incompleta (nada listado ou sumiço acima de MAX_STALE_RATIO), não remove nada,
 * a menos que `force` (--remove-stale: mudança de estrutura confirmada, como a de out/2026).
 */
export function planStaleSources(stored: string[], seen: string[], force = false): { remove: string[]; skipped: string | null } {
  const seenSet = new Set(seen);
  const remove = stored.filter((s) => !seenSet.has(s));
  if (remove.length === 0) return { remove: [], skipped: null };
  if (seen.length === 0) return { remove: [], skipped: "a listagem veio vazia" };
  if (!force && remove.length / stored.length > MAX_STALE_RATIO) {
    return {
      remove: [],
      skipped: `${remove.length} de ${stored.length} sumiram (acima de ${MAX_STALE_RATIO * 100}%), provável falha na listagem ou mudança de estrutura; confira e rode de novo com --remove-stale`,
    };
  }
  return { remove, skipped: null };
}
