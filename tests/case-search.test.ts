import { test } from "node:test";
import assert from "node:assert/strict";
import { caseDocument, matchCasesBySignals, normalizedMessages, searchCasesByText, SUPPORT_TEAM_MARK, type CaseSummary } from "../src/modules/cases/case-search";
import { normalizeLogMessage } from "../src/modules/support/log-citations";

const g = (value: string) => ({ value, evidence: value, commentId: "c1" });
const solr = "Failed to index document(s): Error from server at http://solr:8983/solr: Error loading class 'solr.extraction.ExtractingRequestHandler'";
const cases: CaseSummary[] = [
  {
    id: "a", kind: "erro", title: "Solr não indexa: módulo de extração não carregado",
    problem: { value: "Documentos não são indexados.", evidence: `os documentos não indexam e o log mostra ${solr}`, commentId: "c1" },
    cause: g("O módulo de extração do Solr não estava no classpath."), resolution: g("Copie as bibliotecas de extração e reinicie o Solr."), answer: null,
    fluigVersion: "1.8.2", solvedAt: "2026-05-10", group: "Fluig Squad Documentos", confidence: 0.85,
    signals: [{ level: "ERROR", norm: normalizeLogMessage(solr) }],
  },
  {
    id: "b", kind: "duvida", title: "Como herdar aprovadores da pasta pai nas subpastas", problem: g("Cliente quer saber como a aprovação de pasta funciona."),
    cause: null, resolution: null, answer: g("Marque Herdar aprovadores do pai nas propriedades da subpasta, aba Aprovação."),
    fluigVersion: null, solvedAt: "2026-03-01", group: "Fluig Squad Documentos", confidence: 0.85, signals: [],
  },
];

test("matchCasesBySignals: o erro do server.log encontra o ticket com a mesma mensagem", () => {
  const msgs = normalizedMessages([{ level: "ERROR", message: solr }]);
  const hits = matchCasesBySignals(msgs, cases);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].case.id, "a");
  assert.equal(hits[0].via, "log");
  assert.deepEqual(matchCasesBySignals(normalizedMessages([{ level: "ERROR", message: "java.lang.NullPointerException at com.x.Y" }]), cases), []);
});

test("searchCasesByText: dúvida sem log encontra o caso pelas palavras; pergunta genérica não traz ruído", () => {
  const hits = searchCasesByText("Como faço para herdar os aprovadores da pasta pai nas subpastas?", cases);
  assert.equal(hits[0]?.case.id, "b");
  assert.deepEqual(searchCasesByText("erro no fluig", cases), []);
});

test("caseDocument: marca como orientação do time, não como documentação oficial", () => {
  const doc = caseDocument(cases[0]);
  assert.ok(doc.includes(SUPPORT_TEAM_MARK));
  assert.match(doc, /Não é documentação oficial/);
  assert.match(doc, /Causa confirmada: O módulo de extração/);
});
