import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { createIssueAccumulator } from "@/modules/support/known-issues";
import { parseLog } from "@/modules/support/log-parser";
import { signatureOf } from "@/modules/support/log-analysis";
import { buildCitationIndex, citationMatches, extractQuotedMessages, normalizeLogMessage } from "@/modules/support/log-citations";

const solr = (date: string) =>
  `2026-12-11 00:00:00,278 ERROR [com.totvs.technology.foundation.indexer.solr.SolrIndexer] (pool-46052-thread-2) Error from server at http://10.0.1.22:8983/solr/10097/update/extract?literal.expiration_date_is=${date}T03%3A00%3A00Z&literal.expires_boolean_is=true&literal.documentParent_number_is=14742055&wt=javabin&version=2:  Error loading class 'solr.extraction.ExtractingRequestHandler'`;

describe("Solr respondeu com erro", () => {
  test("vira o problema do artigo e não \"Solr indisponível\"", () => {
    const log = [
      solr("2026-07-15"),
      "2026-12-11 00:00:00,279 WARN  [com.totvs.technology.foundation.indexer.solr.SolrIndexer] (pool-46052-thread-2) Failed to extract content. : com.totvs.technology.foundation.indexer.exception.IndexerException: org.apache.solr.client.solrj.impl.BaseHttpSolrClient$RemoteSolrException: Error from server at http://10.0.1.22:8983/solr/10097/update/extract?literal.expiration_date_is=2026-0",
    ].join("\n");
    const acc = createIssueAccumulator();
    for (const e of parseLog(log).events) acc.feed(e);
    assert.deepEqual(acc.result().map((f) => [f.issue.id, f.count]), [["indexer-solr-remote-error", 2]]);
  });
  test("Solr fora do ar continua sendo indisponibilidade", () => {
    const acc = createIssueAccumulator();
    for (const e of parseLog("2026-12-11 00:00:00,000 ERROR [com.x.SolrIndexer] (t) IOException occurred when talking to server at: http://localhost:8983/solr refused connection at http://localhost:8983/solr").events) acc.feed(e);
    assert.deepEqual(acc.result().map((f) => f.issue.id), ["indexer-solr-down"]);
  });
  test("a mesma resposta do Solr com datas diferentes na URL é um padrão só, com a causa no texto", () => {
    const [a, b] = parseLog([solr("2026-07-15"), solr("2025-07-18")].join("\n")).events;
    assert.equal(signatureOf(a), signatureOf(b));
    assert.match(signatureOf(a), /<url>.*Error loading class/);
  });
});

describe("mensagens citadas sem prefixo de log", () => {
  test("exceção com mensagem, aspas e \"mensagem:\"", () => {
    const text =
      'Ocorrência Ao indexar documentos é recebido a mensagem: Failed to index document(s): : org.apache.solr.client.solrj.impl.HttpSolrClient$RemoteSolrException: Error from server at http://localhost:8983/solr: Server error writing document id FORM1250796 to the index Ambiente TOTVS Fluig';
    const q = extractQuotedMessages(text);
    assert.ok(q.some((m) => m.includes("Server error writing document id FORM1250796 to the index")), JSON.stringify(q));
    const quoted = extractQuotedMessages('Ao tentar criar um novo serviço, é apresentado o erro "Illegal character in authority at index 14: remote+http://x:9990". Ambiente');
    assert.ok(quoted.some((m) => m.startsWith("Illegal character in authority")));
  });
  test("código de artigos de desenvolvimento fica fora", () => {
    assert.deepEqual(extractQuotedMessages('try { x(); } catch (e) { log.error("Erro ao buscar dados do servidor externo: " + e); }'), []);
  });
  test("entra no índice como MSG e casa com o log que contém a mensagem", () => {
    const index = buildCitationIndex([
      { content: 'Ao subir a plataforma, aparece a mensagem: Unable to get managed connection for java:/jdbc/FluigDSRO Ambiente', title: "Perda de conexão", url: "https://x/1" },
    ]);
    const cit = index.find((c) => c.level === "MSG")!;
    assert.ok(cit);
    assert.equal(cit.infoOk, false); // não casa com linhas INFO
    const log = normalizeLogMessage("IJ000453: Unable to get managed connection for java:/jdbc/FluigDSRO");
    assert.ok(citationMatches(log, cit.norm, true));
  });
});
