import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { parseLog } from "@/modules/support/log-parser";
import {
  citedLines,
  linkLogCitations,
  pickRelevantEvents,
  questionTerms,
  renderEvent,
} from "@/modules/support/chat/context";
import { normalizeHistory } from "@/modules/support/chat/prompt";

const LOG = [
  "2026-03-03 08:32:32,000 ERROR [org.hibernate.engine.jdbc.spi.SqlExceptionHelper] (t1) Violation of PRIMARY KEY constraint 'pk_HISTOR_ACES'. Cannot insert duplicate key",
  "2026-03-03 10:20:08,000 ERROR [org.jboss.as.ejb3.invocation] (t2) WFLYEJB0034: EJB Invocation failed on component service/Indexer",
  "Caused by: com.totvs.technology.foundation.indexer.exception.IndexerException: Failed to validate Solr core: 1",
  "Caused by: org.apache.solr.client.solrj.SolrServerException: Server refused connection at: http://172.23.52.19:8983/solr",
  "Caused by: java.net.ConnectException: Connection refused: connect",
  "2026-03-03 10:21:00,000 WARN  [com.fluig.mail.Sender] (t3) Falha ao enviar e-mail para o destinatário",
].join("\n");

const events = parseLog(LOG).events.filter((e) => e.level !== "INFO");

describe("assistente do log: contexto", () => {
  test("termos da pergunta ignoram palavras vazias e acentos", () => {
    const terms = questionTerms("Qual foi o erro do Indexação às 10:20?");
    assert.ok(terms.includes("indexacao"));
    assert.ok(!terms.includes("qual"));
    assert.ok(!terms.includes("erro"));
  });

  test("escolhe eventos pela palavra, inclusive no stack trace (Caused by)", () => {
    const picked = pickRelevantEvents(events, "por que o solr recusou conexão?");
    assert.equal(picked[0].message.includes("WFLYEJB0034"), true);
    assert.ok(!picked.some((e) => e.message.includes("HISTOR_ACES")));
  });

  test("escolhe eventos pelo horário citado na pergunta", () => {
    const picked = pickRelevantEvents(events, "o que aconteceu às 08:32?");
    assert.equal(picked.length, 1);
    assert.match(picked[0].message, /HISTOR_ACES/);
  });

  test("sem nenhuma pista, devolve os erros mais recentes (a IA sempre recebe exemplos)", () => {
    const picked = pickRelevantEvents(events, "resuma tudo");
    assert.ok(picked.length > 0);
    assert.ok(picked.every((e) => e.level === "ERROR" || e.level === "FATAL"));
  });

  test("renderEvent traz a linha numerada e as linhas Caused by", () => {
    const e = events.find((x) => x.message.includes("WFLYEJB0034"))!;
    const text = renderEvent(e);
    assert.match(text, new RegExp(`^\\[L${e.line}\\] `));
    assert.match(text, /↳ Caused by: com\.totvs.*IndexerException/);
    assert.match(text, /↳ Caused by: java\.net\.ConnectException/);
  });
});

describe("assistente do log: citações", () => {
  test("extrai as linhas citadas, sem repetir", () => {
    assert.deepEqual(citedLines("Veja [L10], depois [L25] e de novo [L10]. Doc [2]."), [10, 25]);
  });

  test("só vira link quando a linha existe entre os eventos retidos", () => {
    const out = linkLogCitations("Causa em [L10] e talvez [L99].", new Set([10]));
    assert.match(out, /\[\\\[L10\\\]\]\(#log-line-10\)/);
    assert.ok(out.includes("[L99]") && !out.includes("#log-line-99"));
  });

  test("não altera citações dentro de código", () => {
    const out = linkLogCitations("`[L10]` e ```\n[L10]\n```", new Set([10]));
    assert.ok(!out.includes("#log-line-10"));
  });
});

describe("assistente do log: histórico para a API", () => {
  test("descarta resposta inicial, junta turnos repetidos e termina no assistente", () => {
    const out = normalizeHistory([
      { role: "assistant", content: "oi" },
      { role: "user", content: "a" },
      { role: "user", content: "b" },
      { role: "assistant", content: "c" },
      { role: "user", content: "pergunta sem resposta" },
    ]);
    assert.deepEqual(out.map((t) => t.role), ["user", "assistant"]);
    assert.match(out[0].content, /a\n\nb/);
  });

  test("histórico vazio continua vazio", () => {
    assert.deepEqual(normalizeHistory([]), []);
  });
});

test("crashSignalTexts: procura OutOfMemoryError sozinho em reinício, queda ou memória", async () => {
  const { crashSignalTexts } = await import("../src/modules/support/chat/context");
  const none = { restarts: 0, hasMemoryFinding: false };
  assert.deepEqual(crashSignalTexts("Estou com problema para iniciar o Fluig", none), ["OutOfMemoryError"]);
  assert.deepEqual(crashSignalTexts("o servidor reiniciou", none), ["OutOfMemoryError"]);
  assert.deepEqual(crashSignalTexts("quantos erros de login?", { restarts: 2, hasMemoryFinding: false }), ["OutOfMemoryError"]);
  assert.deepEqual(crashSignalTexts("quantos erros de login?", none), []);
});
