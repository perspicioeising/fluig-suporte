import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseDiagnosis } from "../src/modules/support/chat/diagnosis";

describe("parseDiagnosis", () => {
  it("separa causa, confiança, evidências e próximo passo", () => {
    const d = parseDiagnosis(
      "**Causa provável**\nSolr fora do ar [L10].\n**Confiança:** Alta\n\n**Evidências**\n- [L10] erro\n\n**Próximo passo**\n1. Reiniciar o Solr",
    );
    assert.ok(d);
    assert.equal(d.confidence, "alta");
    assert.match(d.cause, /Solr fora do ar/);
    assert.doesNotMatch(d.cause, /Confiança/);
    assert.match(d.evidence, /\[L10\]/);
    assert.match(d.next, /Reiniciar/);
  });

  it("devolve null para respostas simples", () => {
    assert.equal(parseDiagnosis("Foram 3 erros no período."), null);
  });

  it("guarda o texto anterior às seções", () => {
    const d = parseDiagnosis("Evidência parcial.\n\n**Causa provável**\nX (hipótese)\n\n**Próximo passo**\nColetar logs");
    assert.equal(d?.intro, "Evidência parcial.");
    assert.equal(d?.confidence, null);
  });
});
