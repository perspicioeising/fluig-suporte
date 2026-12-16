import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  expandRows,
  FULL_DOC_CHAR_LIMIT,
  MAX_CONTENT_CHARS,
  PRIMARY_DOC_CHAR_LIMIT,
  type ExpandableRow,
  type SiblingChunk,
} from "@/modules/assistant/expand-sources";

const chunk = (doc: string, i: number, size: number): SiblingChunk => ({ id: `${doc}-${i}`, chunk_index: i, content: `[${doc}#${i}]`.padEnd(size, "x") });
const row = (c: SiblingChunk, doc: string): ExpandableRow => ({ id: c.id, document_id: doc, chunk_index: c.chunk_index, content: c.content, catalog_entry_id: null });

describe("montagem das fontes", () => {
  test("artigo das 10 dicas (6 trechos, ~21 mil caracteres) chega inteiro como fonte principal", () => {
    const sizes = [3935, 3996, 3755, 4050, 4022, 1509];
    const dicas = sizes.map((s, i) => chunk("dicas", i, s));
    const other = [chunk("outro", 0, 3000)];
    const byDoc = new Map([
      ["dicas", dicas],
      ["outro", other],
    ]);
    const out = expandRows([row(dicas[0], "dicas"), row(other[0], "outro")], byDoc, new Set([dicas[0].id, other[0].id]));
    assert.equal(out.length, 2);
    for (let i = 0; i < 6; i++) assert.ok(out[0].content.includes(`[dicas#${i}]`), `trecho ${i}`);
    assert.equal(out[0].maxChars, PRIMARY_DOC_CHAR_LIMIT);
    assert.ok(out[0].content.length <= PRIMARY_DOC_CHAR_LIMIT);
    assert.equal(out[1].maxChars, undefined);
  });

  test("antes da correção, o primeiro trecho já ocupava o limite por fonte", () => {
    // Documenta a causa: 3.935 + separador + o trecho seguinte passam de MAX_CONTENT_CHARS.
    assert.ok(3935 + 7 + 3996 > MAX_CONTENT_CHARS);
  });

  test("principal maior que o limite: janela contígua, seguintes primeiro, em ordem", () => {
    const big = Array.from({ length: 12 }, (_, i) => chunk("big", i, 4000));
    const out = expandRows([row(big[3], "big")], new Map([["big", big]]), new Set([big[3].id]));
    const idx = [...out[0].content.matchAll(/\[big#(\d+)\]/g)].map((m) => Number(m[1]));
    assert.deepEqual(idx, [...idx].sort((a, b) => a - b), "em ordem do documento");
    assert.ok(idx.includes(3));
    assert.ok(idx.filter((i) => i > 3).length >= idx.filter((i) => i < 3).length, "prioriza os seguintes");
    assert.ok(out[0].content.length <= PRIMARY_DOC_CHAR_LIMIT);
  });

  test("outros trechos do documento principal não se repetem como fontes", () => {
    const d = [chunk("d", 0, 2000), chunk("d", 1, 2000), chunk("d", 2, 2000)];
    const out = expandRows([row(d[1], "d"), row(d[2], "d"), row(d[0], "d")], new Map([["d", d]]), new Set(d.map((c) => c.id)));
    assert.equal(out.length, 1);
    assert.ok(out[0].content.startsWith("[d#0]"));
  });

  test("demais fontes continuam limitadas a MAX_CONTENT_CHARS", () => {
    const p = [chunk("p", 0, 1000)];
    const small = [chunk("s", 0, 3000), chunk("s", 1, 3000)]; // cabe em FULL_DOC_CHAR_LIMIT
    const large = Array.from({ length: 6 }, (_, i) => chunk("l", i, 3000)); // não cabe
    assert.ok(6 * 3000 > FULL_DOC_CHAR_LIMIT);
    const byDoc = new Map([
      ["p", p],
      ["s", small],
      ["l", large],
    ]);
    const out = expandRows([row(p[0], "p"), row(small[1], "s"), row(large[2], "l")], byDoc, new Set([p[0].id, small[1].id, large[2].id]));
    assert.ok(out[1].content.startsWith("[s#0]"), "artigo pequeno começa do início");
    assert.ok(out[1].content.length <= MAX_CONTENT_CHARS);
    assert.ok(out[2].content.includes("[l#2]"));
    assert.ok(out[2].content.length <= MAX_CONTENT_CHARS);
  });

  test("resultado semântico (LYNN) é localizado no documento e vira a fonte principal expandida", () => {
    const title = "10 dicas para turbinar seu TOTVS Fluig melhorando desempenho e estabilidade";
    const dicas = [0, 1, 2].map((i) => ({ id: `dicas-${i}`, chunk_index: i, content: `${title}\nDica ${i * 3 + 1}: texto da dica número ${i} `.padEnd(3900, "y") }));
    // O LYNN recorta o mesmo texto: começo igual ao do trecho 1, quebras de linha diferentes.
    const semantic: ExpandableRow = { id: "lynn:dicas:0", document_id: "dicas", content: `${title} Dica 4:   texto da dica número 1 yyyy`, catalog_entry_id: null };
    const out = expandRows([semantic], new Map([["dicas", dicas]]), new Set());
    assert.equal(out[0].maxChars, PRIMARY_DOC_CHAR_LIMIT);
    for (let i = 0; i < 3; i++) assert.ok(out[0].content.includes(`Dica ${i * 3 + 1}:`), `dica do trecho ${i}`);
  });

  test("resultado semântico não localizado fica como veio", () => {
    const d = [chunk("d", 0, 2000)];
    const semantic: ExpandableRow = { id: "lynn:d:0", document_id: "d", content: "texto que não está em nenhum trecho local, com mais de quarenta caracteres", catalog_entry_id: null };
    const out = expandRows([semantic], new Map([["d", d]]), new Set());
    assert.equal(out[0], semantic);
  });

  test("catálogo e resultado semântico sem posição ficam como vieram; principal é a primeira fonte de documentação", () => {
    const cat: ExpandableRow = { id: "cat", content: "GET /api/x", catalog_entry_id: "e1" };
    const sem: ExpandableRow = { id: "sem", document_id: "z", content: "trecho do LYNN", catalog_entry_id: null };
    const d = [chunk("d", 0, 5000), chunk("d", 1, 5000)];
    const out = expandRows([cat, sem, row(d[0], "d")], new Map([["d", d]]), new Set([d[0].id]));
    assert.equal(out[0], cat);
    assert.equal(out[1], sem);
    assert.ok(out[2].content.includes("[d#1]"));
    assert.equal(out[2].maxChars, PRIMARY_DOC_CHAR_LIMIT);
  });
});
