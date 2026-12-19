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

  it("resposta com vários problemas fica em Markdown normal (não junta os seguintes no Próximo passo)", () => {
    const multi =
      "## Principais problemas\n\n### 1. Erro no evento\n\n**Causa provável**\nScript quebrado.\n\n**Evidências**\n- erro [L10]\n\n**Próximo passo**\n1. Corrigir o script\n\n### 2. Dataset executando há 47 horas\n\n- Thread presa.\n- **Próximo passo:** no Explorador, conferir o dataset.";
    assert.equal(parseDiagnosis(multi), null);
    // Rótulo dentro de item de lista não abre bloco.
    assert.equal(parseDiagnosis("- **Causa provável:** X\n- **Próximo passo:** Y"), null);
    // Bloco repetido também não.
    assert.equal(parseDiagnosis("**Causa provável**\nA\n\n**Próximo passo**\nB\n\n**Causa provável**\nC"), null);
  });

  it("título antes do primeiro bloco continua valendo como introdução", () => {
    const d = parseDiagnosis("### Erro no evento 069\n\n**Causa provável**\nScript.\n\n**Próximo passo**\nCorrigir.");
    assert.ok(d);
    assert.match(d.intro, /Erro no evento 069/);
  });

  it("guarda o texto anterior às seções", () => {
    const d = parseDiagnosis("Evidência parcial.\n\n**Causa provável**\nX (hipótese)\n\n**Próximo passo**\nColetar logs");
    assert.equal(d?.intro, "Evidência parcial.");
    assert.equal(d?.confidence, null);
  });
});
