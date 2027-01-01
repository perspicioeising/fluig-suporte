/**
 * Monta o texto de cada fonte a partir dos trechos do mesmo documento. Função pura, testada em
 * tests/expand-sources.test.ts (a busca em si depende do banco; ver retrieve.ts).
 *
 * - Fonte PRINCIPAL (a primeira de documentação, a mais relevante): até PRIMARY_DOC_CHAR_LIMIT.
 *   Artigo que cabe vai inteiro; maior que isso, vai o trecho encontrado com os vizinhos,
 *   primeiro os seguintes (listas como "10 dicas" continuam para a frente). Sem isso, um artigo
 *   cujo primeiro trecho já ocupava o limite por fonte chegava ao modelo só com a introdução.
 * - Demais fontes: até MAX_CONTENT_CHARS. Artigo pequeno (<= FULL_DOC_CHAR_LIMIT) vai do começo,
 *   em ordem, até esse limite; senão, o trecho com os vizinhos (±ADJACENT_WINDOW) que couberem.
 *   Teto do contexto: ~24 mil + 9 × 4 mil caracteres (~15 mil tokens).
 * Resultado semântico (LYNN) vem sem posição no documento: o trecho é localizado entre os trechos
 * locais pelo começo do texto (o LYNN recorta o mesmo texto que o Fluig Hubble enviou) e passa a ser
 * expandido como os demais. Não localizado, fica como veio. Entradas do catálogo ficam como vieram.
 */

export const MAX_CONTENT_CHARS = 4000;
export const PRIMARY_DOC_CHAR_LIMIT = 24_000;
export const FULL_DOC_CHAR_LIMIT = 12_000;
export const ADJACENT_WINDOW = 4;
const SEP = "\n\n---\n\n";

export type ExpandableRow = {
  id: string;
  document_id?: string;
  chunk_index?: number;
  content: string;
  catalog_entry_id: string | null;
  /** Limite de caracteres desta fonte (definido aqui; ausente = MAX_CONTENT_CHARS). */
  maxChars?: number;
};

export type SiblingChunk = { id: string; chunk_index: number; content: string };

const expandable = (row: ExpandableRow) => !row.catalog_entry_id && !!row.document_id && row.chunk_index != null;

const squash = (s: string) => s.replace(/\s+/g, " ").trim();

/** Trecho local que contém o começo (ou o meio) do texto de um resultado semântico. */
export function locateChunk(text: string, siblings: SiblingChunk[]): SiblingChunk | null {
  const t = squash(text);
  const local = siblings.map((s) => ({ s, text: squash(s.content) }));
  const mid = Math.floor(t.length / 2);
  for (const probe of [t.slice(0, 160), t.slice(0, 80), t.slice(mid, mid + 80)]) {
    if (probe.length < 40) continue;
    const found = local.find((l) => l.text.includes(probe));
    if (found) return found.s;
  }
  return null;
}

/** Dá posição ao resultado semântico quando o trecho é localizado no documento. */
function resolve<T extends ExpandableRow>(row: T, byDoc: Map<string, SiblingChunk[]>): T {
  if (row.catalog_entry_id || !row.document_id || row.chunk_index != null) return row;
  const hit = locateChunk(row.content, byDoc.get(row.document_id) ?? []);
  return hit ? { ...row, chunk_index: hit.chunk_index, content: hit.content } : row;
}

const join = (chunks: SiblingChunk[]) =>
  [...chunks]
    .sort((a, b) => a.chunk_index - b.chunk_index)
    .map((c) => c.content)
    .join(SEP);

/** Trecho encontrado mais vizinhos (seguintes primeiro), em ordem, sem passar de `cap`. */
function grow(hit: SiblingChunk, siblings: SiblingChunk[], cap: number, skip: (s: SiblingChunk) => boolean, window: number): SiblingChunk[] {
  const sorted = [...siblings].sort((a, b) => a.chunk_index - b.chunk_index);
  const picked: SiblingChunk[] = [hit];
  let size = hit.content.length;
  const after = sorted.filter((s) => s.chunk_index > hit.chunk_index && s.chunk_index <= hit.chunk_index + window);
  const before = sorted.filter((s) => s.chunk_index < hit.chunk_index && s.chunk_index >= hit.chunk_index - window).reverse();
  // Contíguo: para ao primeiro vizinho que não cabe (não pula para um trecho mais distante).
  for (const side of [after, before]) {
    for (const s of side) {
      if (skip(s)) continue;
      if (size + SEP.length + s.content.length > cap) break;
      picked.push(s);
      size += SEP.length + s.content.length;
    }
  }
  return picked;
}

/**
 * Expande as fontes em ordem de relevância. `byDoc`: todos os trechos de cada documento citado.
 * `knownIds`: trechos que a busca já trouxe como fontes próprias (não repetidos nas demais).
 */
export function expandRows<T extends ExpandableRow>(input: T[], byDoc: Map<string, SiblingChunk[]>, knownIds: Set<string>): T[] {
  const ordered = input.map((r) => resolve(r, byDoc));
  const primary = ordered.find((r) => expandable(r) && (byDoc.get(r.document_id!)?.length ?? 0) > 0);
  const usedByPrimary = new Set<string>();
  const fullDocsSent = new Set<string>();
  const out: T[] = [];
  for (const row of ordered) {
    if (!expandable(row)) {
      out.push(row);
      continue;
    }
    if (usedByPrimary.has(row.id)) continue;
    const docId = row.document_id!;
    if (fullDocsSent.has(docId)) continue;
    const siblings = byDoc.get(docId) ?? [];
    const hit =
      siblings.find((s) => s.id === row.id) ??
      siblings.find((s) => s.chunk_index === row.chunk_index) ?? { id: row.id, chunk_index: row.chunk_index!, content: row.content };
    if (usedByPrimary.has(hit.id)) continue;
    const total = siblings.reduce((n, s) => n + s.content.length, 0) + SEP.length * Math.max(0, siblings.length - 1);

    if (row === primary) {
      // Artigo inteiro quando cabe; senão, a maior janela contígua ao redor do trecho encontrado.
      const picked = total <= PRIMARY_DOC_CHAR_LIMIT ? siblings : grow(hit, siblings, PRIMARY_DOC_CHAR_LIMIT, () => false, Number.MAX_SAFE_INTEGER);
      for (const s of picked) usedByPrimary.add(s.id);
      if (total <= PRIMARY_DOC_CHAR_LIMIT) fullDocsSent.add(docId);
      out.push({ ...row, content: join(picked.length ? picked : [hit]), maxChars: PRIMARY_DOC_CHAR_LIMIT });
      continue;
    }

    if (siblings.length > 0 && total <= FULL_DOC_CHAR_LIMIT) {
      fullDocsSent.add(docId);
      out.push({ ...row, content: join(siblings).slice(0, MAX_CONTENT_CHARS) });
      continue;
    }
    const picked = grow(hit, siblings, MAX_CONTENT_CHARS, (s) => knownIds.has(s.id) || usedByPrimary.has(s.id), ADJACENT_WINDOW);
    out.push({ ...row, content: join(picked) });
  }
  return out;
}
