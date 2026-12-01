import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildMultipart, parseMultipartSpec, MAX_MULTIPART_FILE_BYTES } from "../src/modules/tester/multipart";

describe("multipart do API Tester", () => {
  it("monta campos e arquivo com boundary e o Request do Node consegue ler", async () => {
    const r = buildMultipart({
      fields: [{ name: "descricao", value: "teste áé" }],
      file: { field: "file", fileName: "a.txt", contentType: "text/plain", base64: Buffer.from("conteudo\n").toString("base64") },
    });
    assert.ok(r.ok);
    assert.match(r.contentType, /^multipart\/form-data; boundary=/);
    // Usa o parser de multipart do próprio runtime (undici) para provar que o corpo é válido.
    const form = await new Request("http://x/", { method: "POST", headers: { "content-type": r.contentType }, body: new Uint8Array(r.body) }).formData();
    assert.equal(form.get("descricao"), "teste áé");
    const file = form.get("file") as File;
    assert.equal(file.name, "a.txt");
    assert.equal(await file.text(), "conteudo\n");
    assert.doesNotMatch(r.summary, /conteudo/);
  });

  it("neutraliza aspas e quebras de linha nos nomes", () => {
    const r = buildMultipart({ fields: [{ name: 'a"\r\nX-Inj: 1', value: "v" }], file: null });
    assert.ok(r.ok);
    assert.doesNotMatch(r.body.toString("utf8"), /\r\nX-Inj: 1/);
  });

  it("recusa arquivo vazio, grande demais e especificação vazia ou inválida", () => {
    assert.equal(buildMultipart({ fields: [], file: { field: "f", fileName: "x", base64: "" } }).ok, false);
    const big = Buffer.alloc(MAX_MULTIPART_FILE_BYTES + 1).toString("base64");
    assert.equal(buildMultipart({ fields: [], file: { field: "f", fileName: "x", base64: big } }).ok, false);
    assert.equal(parseMultipartSpec("").ok, false);
    assert.equal(parseMultipartSpec("{x").ok, false);
    assert.equal(parseMultipartSpec(JSON.stringify({ fields: [], file: null })).ok, false);
    assert.equal(parseMultipartSpec(JSON.stringify({ fields: [{ name: "a", value: "b" }] })).ok, true);
  });
});
