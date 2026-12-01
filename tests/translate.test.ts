import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { looksPortuguese } from "../scripts/ingest/translate";

describe("detecção de texto já em português", () => {
  it("reconhece português e inglês", () => {
    assert.equal(looksPortuguese("Realiza o upload de documentos e publica com propriedades padrão"), true);
    assert.equal(looksPortuguese("Remover Upload de Arquivos"), true);
    assert.equal(looksPortuguese("Creates a simple folder. It is necessary that the document is in the folder upload user."), false);
    assert.equal(looksPortuguese("Returns the status of the selected monitor"), false);
  });
});
