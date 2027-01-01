import { test } from "node:test";
import assert from "node:assert/strict";
import { composeKbDocument, documentIdFromName, kbDocName, kbSearchUrl, parseKbSearch, readKbId, readKbIdentity } from "../src/modules/assistant/lynn-kb-core";
import { readLynnConfig } from "../src/modules/assistant/lynn-core";
import { mergeSources, stripKbHeader } from "../src/modules/assistant/merge-sources";

const DOC = "06b10327-838e-728f-8000-000bbd4dd9e9";

test("KB LYNN: nome do arquivo identifica o documento local; outros arquivos são ignorados", () => {
  assert.equal(kbDocName(DOC), `hubble-${DOC}.md`);
  assert.equal(documentIdFromName(`hubble-${DOC}.md`), DOC);
  assert.equal(documentIdFromName("22eb7098.txt"), null);
  assert.equal(documentIdFromName("hubble-teste-a.md"), null);
  assert.equal(documentIdFromName(undefined), null);
});

test("KB LYNN: base própria usa prefixo próprio sem confundir com a original", () => {
  assert.equal(kbDocName(DOC, "hubblev2"), `hubblev2-${DOC}.md`);
  // Sem prefixo (busca do app): aceita as duas bases.
  assert.equal(documentIdFromName(`hubblev2-${DOC}.md`), DOC);
  // Com prefixo (script de sincronização): só os arquivos daquela base.
  assert.equal(documentIdFromName(`hubblev2-${DOC}.md`, "hubble"), null);
  assert.equal(documentIdFromName(`hubble-${DOC}.md`, "hubblev2"), null);
  assert.equal(documentIdFromName(`hubble-${DOC}.md`, "hubble"), DOC);
  assert.equal(documentIdFromName(`outro-${DOC}.md`), null);
});

test("KB LYNN: identidade da base (padrão = original; nova exige nome e prefixo)", () => {
  const original = readKbIdentity({});
  assert.ok(original.ok && original.identity.prefix === "hubble" && original.identity.name === "Hubble – documentação Fluig");
  const v2 = readKbIdentity({ LYNN_KB_NAME: "Fluig Hubble v2 – documentação Fluig", LYNN_KB_DOC_PREFIX: "HubbleV2" });
  assert.ok(v2.ok && v2.identity.prefix === "hubblev2" && v2.identity.name === "Fluig Hubble v2 – documentação Fluig");
  // Nome novo com os arquivos da original (ou o contrário) mexeria na base dos outros projetos.
  assert.equal(readKbIdentity({ LYNN_KB_NAME: "Fluig Hubble v2" }).ok, false);
  assert.equal(readKbIdentity({ LYNN_KB_DOC_PREFIX: "hubblev2" }).ok, false);
  assert.equal(readKbIdentity({ LYNN_KB_NAME: "X", LYNN_KB_DOC_PREFIX: "base" }).ok, false);
});

test("KB LYNN: lê a resposta NodeWithScore e ordena por relevância", () => {
  const body = JSON.stringify([
    { node: { text: "trecho a", extra_info: { filename: `hubble-${DOC}.md` } }, score: 0.2, class_name: "NodeWithScore" },
    { node: { text: "de outra equipe", extra_info: { filename: "22eb7098.txt" } }, score: 0.9 },
    { node: { text: "trecho b", extra_info: { filename: "hubble-11111111-2222-3333-4444-555555555555.md" } }, score: 0.45 },
    { node: { text: "   ", extra_info: { filename: `hubble-${DOC}.md` } }, score: 0.99 },
    "formato estranho",
  ]);
  const hits = parseKbSearch(body);
  assert.deepEqual(
    hits.map((h) => [h.text, h.documentId]),
    [
      ["trecho b", "11111111-2222-3333-4444-555555555555"],
      ["trecho a", DOC],
    ],
  );
  assert.deepEqual(parseKbSearch("não é json"), []);
  assert.deepEqual(parseKbSearch(JSON.stringify({ erro: 1 })), []);
});

test("KB LYNN: URL da busca fica no mesmo domínio da API de agentes", () => {
  const cfg = readLynnConfig({ LYNN_API_KEY: "k", LYNN_PROJECT: "meu-projeto", LYNN_AGENT_ID: "1" });
  assert.ok(cfg.ok);
  assert.equal(
    kbSearchUrl(cfg.config, "kb-1").href,
    "https://totvs.studio.lynn.totvs.ai/api/kb/projects/meu-projeto/knowledge-bases/kb-1/search",
  );
  assert.equal(readKbId({ LYNN_KB_ID: "06b10300-9391-7e6f-8000-3e3d6a217517" }), "06b10300-9391-7e6f-8000-3e3d6a217517");
  assert.equal(readKbId({ LYNN_KB_ID: "../x" }), null);
  assert.equal(readKbId({}), null);
});

test("KB LYNN: documento enviado tem título e fonte, e o cabeçalho sai antes de citar", () => {
  const text = composeKbDocument({ title: "Usuários", url: "https://api.fluig.com/x", chunks: ["GET /users", " Lista usuários. "] });
  assert.equal(text, "# Usuários\n\nFonte: https://api.fluig.com/x\n\nGET /users\n\nLista usuários.\n");
  assert.equal(stripKbHeader(text), "GET /users\n\nLista usuários.");
  // Trecho do meio do documento (sem cabeçalho) fica como está.
  assert.equal(stripKbHeader("Lista usuários."), "Lista usuários.");
});

test("busca híbrida: reforços primeiro, alterna semântica e palavra-chave, sem repetir documento", () => {
  const row = (id: string, url: string) => ({ id, url });
  const merged = mergeSources({
    boosted: [row("b1", "u1")],
    keyword: [row("k1", "u2"), row("k2", "u3"), row("k3", "u4")],
    semantic: [row("s1", "u2"), row("s2", "u5"), row("s3", "u6")],
    max: 5,
  });
  // s1 vem antes de k1 (mesmo documento): k1 entra também, porque palavra-chave pode repetir documento.
  assert.deepEqual(merged.map((r) => r.id), ["b1", "s1", "k1", "s2", "k2"]);

  // Reforços em excesso não tomam as vagas reservadas para a semântica.
  const crowded = mergeSources({
    boosted: Array.from({ length: 8 }, (_, i) => row(`b${i}`, `ub${i}`)),
    keyword: [],
    semantic: [row("s1", "us1"), row("s2", "us2"), row("s3", "us3"), row("s4", "us4")],
    max: 8,
  });
  assert.deepEqual(crowded.map((r) => r.id), ["b0", "b1", "b2", "b3", "b4", "s1", "s2", "s3"]);
  // Sem semântica, o resultado é o da busca atual.
  assert.deepEqual(
    mergeSources({ boosted: [], keyword: [row("k1", "u1"), row("k2", "u1")], semantic: [], max: 8 }).map((r) => r.id),
    ["k1", "k2"],
  );
});
