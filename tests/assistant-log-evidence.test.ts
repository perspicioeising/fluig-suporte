import { test } from "node:test";
import assert from "node:assert/strict";
import { causeOf, logEvidenceOf, ruleDocument } from "../src/modules/assistant/log-evidence";
import { SYSTEM_PROMPT } from "../src/modules/assistant/prompt";

// Pergunta real (grupo de Fundação), como chegou ao assistente.
const PERGUNTA = `preciso analisar esse erro, existe documentação explicando o problema?

Durante a indexação, está acontecendo um erro só que ele só acontece quando essa indexação está em andamento, documentos novos, por exemplo, não gera:
2026-12-18 23:59:28,990 WARN  [com.totvs.technology.foundation.indexer.solr.SolrIndexer] (pool-3081-thread-2) Failed to extract content. : com.totvs.technology.foundation.indexer.exception.IndexerException: org.apache.solr.client.solrj.impl.BaseHttpSolrClient$RemoteSolrException: Error from server at http://10.0.1.22:8983/solr/10097/update/extract?:  Error loading class 'solr.extraction.ExtractingRequestHandler'`;

test("causeOf: o fim da cadeia de exceções, sem a URL", () => {
  assert.equal(
    causeOf("Failed to extract content. : com.x.IndexerException: org.y.RemoteSolrException: Error from server at http://10.0.1.22:8983/solr/10097/update/extract?:  Error loading class 'solr.extraction.ExtractingRequestHandler'"),
    "Error loading class 'solr.extraction.ExtractingRequestHandler'",
  );
});

test("logEvidenceOf: reconhece a regra do Fluig Hubble e monta a busca pela causa", () => {
  const ev = logEvidenceOf(PERGUNTA);
  assert.ok(ev);
  assert.ok(ev.issues.some((k) => k.id === "indexer-solr-remote-error"), ev.issues.map((k) => k.id).join(","));
  assert.ok(ev.causes.some((c) => c.includes("ExtractingRequestHandler")));
  assert.ok(ev.queries.some((q) => /Error loading class solr\.extraction\.ExtractingRequestHandler/i.test(q)), JSON.stringify(ev.queries));
  assert.ok(!ev.queries.some((q) => /10\.0\.1\.22|23:59|pool/.test(q)), "sem IP, hora nem thread na busca");
  const doc = ruleDocument(ev.issues.find((k) => k.id === "indexer-solr-remote-error")!);
  assert.match(doc.content, /ExtractingRequestHandler/);
  assert.match(doc.url, /centraldeatendimento\.totvs\.com/);
});

test("pergunta sem log não gera evidência", () => {
  assert.equal(logEvidenceOf("Como consulto um dataset pela API REST?"), null);
});

test("prompt: não manda o usuário pesquisar na Central", () => {
  assert.match(SYSTEM_PROMPT, /NUNCA mande o usuário "pesquisar a mensagem na Central"/);
  assert.ok(!/deve ser consultado no TDN \(tdn\.totvs\.com\) ou na Central/.test(SYSTEM_PROMPT));
});
