import { test } from "node:test";
import assert from "node:assert/strict";
import { caseStatus, compareRuns, extractUrls, parseJudge, sourceHit, summarizeRun, type CaseResult } from "../scripts/eval/eval-core";
import { looksLikeGap } from "../src/modules/feedback/gaps";

test("fonte esperada: URLs da anotação e comparação tolerante", () => {
  const urls = extractUrls("Deve citar https://tdn.totvs.com/pages/viewpage.action?pageId=123. e o artigo (https://centraldeatendimento.totvs.com/hc/pt-br/articles/9/)");
  assert.deepEqual(urls, ["https://tdn.totvs.com/pages/viewpage.action?pageId=123", "https://centraldeatendimento.totvs.com/hc/pt-br/articles/9/"]);
  assert.equal(sourceHit(urls, ["https://TDN.totvs.com/pages/viewpage.action?pageId=123#x"]), true);
  assert.equal(sourceHit(urls, ["https://tdn.totvs.com/pages/viewpage.action?pageId=999"]), false);
  assert.equal(sourceHit([], ["https://tdn.totvs.com/x"]), null);
});

test("nota do juiz: JSON ou palavra no texto", () => {
  assert.deepEqual(parseJudge('Ok: {"nota":"parcial","motivo":"faltou o passo 2"}'), { nota: "parcial", motivo: "faltou o passo 2" });
  assert.equal(parseJudge("A resposta está errada porque...")?.nota, "errado");
  assert.equal(parseJudge("sem veredito"), null);
});

test("situação do caso e comparação entre rodadas", () => {
  assert.equal(caseStatus(false, "certo"), "falhou");
  assert.equal(caseStatus(true, "errado"), "falhou");
  assert.equal(caseStatus(null, "parcial"), "parcial");
  assert.equal(caseStatus(null, null), "passou");
  const r = (id: string, status: CaseResult["status"]): CaseResult => ({ id, question: id, status, sourceHit: null, verdict: null, reason: "", citedUrls: [] });
  const { regressions, fixed } = compareRuns([r("a", "passou"), r("b", "falhou"), r("c", "passou")], [r("a", "falhou"), r("b", "passou"), r("c", "passou"), r("d", "falhou")]);
  assert.deepEqual(regressions.map((x) => x.id), ["a"]);
  assert.deepEqual(fixed.map((x) => x.id), ["b"]);
  assert.deepEqual(summarizeRun([r("a", "passou"), r("b", "parcial"), r("c", "falhou"), r("d", "passou")]), { total: 4, passou: 2, parcial: 1, falhou: 1, pct: 50 });
});

test("lacuna: sem fonte, 'não encontrei informação' no começo ou documento fora do contexto", () => {
  assert.equal(looksLikeGap("qualquer", 0), true);
  assert.equal(looksLikeGap("Não encontrei informação suficiente na documentação oficial importada.", 3), true);
  assert.equal(looksLikeGap("Para a 2.0, a página Gestão de logs não veio no contexto desta consulta.", 5), true);
  assert.equal(looksLikeGap("# Como diminuir os logs\n\nA documentação traz três abordagens...", 5), false);
});
