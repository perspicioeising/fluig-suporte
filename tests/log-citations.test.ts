import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  buildCitationIndex,
  citationMatches,
  createInfoCitationMatcher,
  extractLogLines,
  matchGroupsToCitations,
  normalizeLogMessage,
} from "@/modules/support/log-citations";
import { analyzeLogFile } from "@/modules/support/stream-reader";
import { analyzeLogFileParallel, inProcessRunner } from "@/modules/support/parallel-analysis";

const asFile = (text: string) => Object.assign(new Blob([text]), { name: "server.log", lastModified: 1 }) as unknown as File;

describe("linhas de log citadas nos artigos", () => {
  test("separa linhas emendadas no texto do artigo e tira data, categoria e thread", () => {
    const text =
      "Update 1 Failed15:07:49,370 ERROR [stderr] (Thread-76) ERROR EXECUTING UPDATES. EXECUTION FAIL.15:07:49,370 ERROR [stderr] (Thread-76) java.lang.Exception: DIRECTORY NOT FOUND";
    assert.deepEqual(extractLogLines(text), [
      { level: "ERROR", message: "ERROR EXECUTING UPDATES. EXECUTION FAIL." },
      { level: "ERROR", message: "java.lang.Exception: DIRECTORY NOT FOUND" },
    ]);
  });

  test("ignora linha de stack trace e corta o stack emendado na mensagem", () => {
    const text = [
      "2026-01-01 10:00:00,000 ERROR [stderr] (default task-1) at com.totvs.technology.wcm.WCMService.access$300(WCMService.java:86)",
      "ERROR [com.fluig.X] (default task-2) Falha ao gravar o documento no volume padrão at com.fluig.X.save(X.java:10)",
    ].join("\n");
    assert.deepEqual(extractLogLines(text), [{ level: "ERROR", message: "Falha ao gravar o documento no volume padrão" }]);
  });

  test("reconhece WARNING/SEVERE e Caused by", () => {
    const text = "WARNING [javax.mail] (m) expected resource not found\nCaused by: java.sql.SQLException: Listener refused the connection";
    assert.deepEqual(extractLogLines(text), [
      { level: "WARN", message: "expected resource not found" },
      { level: "CAUSED", message: "java.sql.SQLException: Listener refused the connection" },
    ]);
  });

  test("índice junta a mesma mensagem de artigos diferentes e descarta mensagens curtas", () => {
    const line = "ERROR [org.hibernate.engine.jdbc.spi.SqlExceptionHelper] (default task-1) Duplicate entry '9999999' for key 'TABELA.PRIMARY'";
    const index = buildCitationIndex([
      { content: line, title: "Artigo A", url: "https://a" },
      { content: line.replace("9999999", "42"), title: "Artigo B", url: "https://b" },
      { content: line, title: "Artigo A (outro trecho)", url: "https://a" },
      { content: "INFO [x] (t) OS_NAME = Linux", title: "Curto", url: "https://c" },
    ]);
    assert.equal(index.length, 1);
    assert.equal(index[0].norm, "duplicate entry <str> for key <str>");
    assert.deepEqual(
      index[0].docs.map((d) => d.url),
      ["https://a", "https://b"],
    );
  });
});

describe("citações para linhas INFO", () => {
  test("linha INFO de despejo de log no artigo não vale para INFO; citada sozinha, vale", () => {
    const dump = [
      "INFO [a] (t) Builder rodando sem o mobile para o tenant principal",
      "INFO [a] (t) OS_NAME = Linux e versão do kernel conhecida",
      "INFO [a] (t) Executando Dataset com ID ds_RMConsulta do tipo Avançado.",
      "INFO [a] (t) Quantidade de registros retornados pelo dataset principal",
    ].join("\n");
    const index = buildCitationIndex([
      { content: dump, title: "Despejo", url: "https://dump" },
      { content: "Veja a mensagem INFO [b] (t) Erro ao executar o dataset DsGeneric: java.lang.ClassNotFoundException", title: "Artigo", url: "https://a" },
      { content: "Na subida: INFO [c] (t) == Fluig is up and running right now. ==", title: "Subida", url: "https://s" },
    ]);
    const ok = new Map(index.map((c) => [c.text, c.infoOk]));
    assert.equal(ok.get("Builder rodando sem o mobile para o tenant principal"), false);
    assert.equal(ok.get("Erro ao executar o dataset DsGeneric: java.lang.ClassNotFoundException"), true);
    // Mensagem normal de subida: aparece em todo log, não vale para INFO.
    assert.equal(ok.get("== Fluig is up and running right now. =="), false);
  });

  test("mensagem INFO curta (< 30) não vale para INFO", () => {
    const [c] = buildCitationIndex([{ content: "INFO [a] (t) Builder rodando sem o mobile", title: "A", url: "https://a" }]);
    assert.equal(c.infoOk, false);
  });
});

describe("regra de ligação", () => {
  test("mesma mensagem com valores diferentes casa", () => {
    const [cit] = buildCitationIndex([
      { content: "ERROR [h] (t) Duplicate entry '9999999' for key 'TABELA.PRIMARY'", title: "A", url: "https://a" },
    ]);
    const groups = [{ signature: "s1", sample: "Duplicate entry '1135306' for key 'TABELA.PRIMARY'" }];
    assert.equal(matchGroupsToCitations(groups, [cit]).get("s1")?.[0], cit);
  });

  test("artigo que emenda texto depois da mensagem casa só em WARN/ERROR (regra solta)", () => {
    const msg = normalizeLogMessage("Connection failed and the session will be stopped: Connection refused: connect");
    const cit = normalizeLogMessage("Connection failed and the session will be stopped: Connection refused: connect O que pode estar causando");
    assert.equal(citationMatches(msg, cit, true), true);
    assert.equal(citationMatches(msg, cit, false), false);
  });

  test("trecho citado contido na mensagem do log casa", () => {
    const msg = normalizeLogMessage("IJ000604: Throwable while attempting to get a new connection: null: javax.resource.ResourceException: Could not create connection");
    const cit = normalizeLogMessage("Throwable while attempting to get a new connection");
    assert.equal(citationMatches(msg, cit, false), true);
  });

  test("só a mesma exceção não basta (Quartz não liga ao artigo do FluigDS)", () => {
    const quartz = normalizeLogMessage("ClusterManager: Error managing cluster: Failed to obtain DB connection from data source 'myDS': java.sql.SQLException");
    const fluigDs = normalizeLogMessage("IJ000453: Unable to get managed connection for java:/jdbc/FluigDS: java.sql.SQLException");
    assert.equal(citationMatches(quartz, fluigDs, true), false);
  });

  test("nome da thread no começo da mensagem não conta como começo igual", () => {
    const msg = normalizeLogMessage("(Thread-11 (ActiveMQ-client-global-threads)) Instancia de widget sem um recurso associado");
    const cit = normalizeLogMessage("(Thread-30 (ActiveMQ-client-global-threads)) com.totvs.technology.foundation.common.exception.FDNCreateException: erro");
    assert.equal(msg, "instancia de widget sem um recurso associado");
    assert.equal(citationMatches(msg, cit, true), false);
  });

  test("prefixo de pacote Java igual não basta (outra função, outra causa)", () => {
    const slow = normalizeLogMessage("CustomizationManagerImpl.invokeFunction.createDataset executou por 19 segundos");
    const cit = normalizeLogMessage("CustomizationManagerImpl.invokeFunction.validateForm executou por 1 segundo");
    assert.equal(citationMatches(slow, cit, true), false);
    const a = normalizeLogMessage("StreamControlWCM failed: java.lang.RuntimeException: java.lang.IllegalStateException: UT010019: Response already commited");
    const b = normalizeLogMessage("StreamControlWCM failed: java.lang.RuntimeException: javax.ejb.EJBException: java.nio.file.InvalidPathException");
    assert.equal(citationMatches(a, b, true), false);
  });

  test("citação que é só a exceção fica fora do índice", () => {
    const index = buildCitationIndex([
      { content: "ERROR [x] (t) null: java.lang.NullPointerException", title: "A", url: "https://a" },
      { content: "Caused by: java.sql.SQLException: null", title: "B", url: "https://b" },
    ]);
    assert.deepEqual(index, []);
  });

  test("mensagem curta não casa nem se for igual", () => {
    assert.equal(citationMatches("erro geral", "erro geral", true), false);
  });

  test("começo genérico igual não basta (mesma mensagem-envelope, outro componente)", () => {
    const log = normalizeLogMessage("WFLYEJB0034: EJB Invocation failed on component wdk/Workflow for method public abstract java.util.List");
    const cit = normalizeLogMessage("WFLYEJB0034: EJB Invocation failed on component TotvsLicenseService for method public abstract void");
    assert.equal(citationMatches(log, cit, true), false);
  });

  test("caminho entre aspas muda e a mensagem continua igual", () => {
    const a = normalizeLogMessage("Ocorreu um erro ao fazer a copia do arquivo: Destination 'C:\\fluig\\a.war' exists but is read-only");
    const b = normalizeLogMessage("Ocorreu um erro ao fazer a copia do arquivo: Destination 'D:\\x.war' exists but is read-only: java.io.IOException");
    assert.equal(citationMatches(a, b, true), true);
  });
});

describe("linhas INFO citadas", () => {
  const event = (line: number, message: string, level: "INFO" | "WARN" = "INFO") => ({ level, message, category: "c", line, epochMs: line * 1000 });

  test("conta só INFO que casa e junta pedaços na ordem do arquivo", () => {
    const norm = normalizeLogMessage("Executando Dataset com ID ds_RMConsulta do tipo Avançado.");
    // O matcher compara o que receber; quem filtra as citações válidas para INFO é o índice (infoOk).
    const a = createInfoCitationMatcher([norm]);
    const b = createInfoCitationMatcher([norm]);
    a.feed(event(5, "Executando Dataset com ID ds_RMConsulta do tipo Avançado."));
    a.feed(event(6, "Executando Dataset com ID ds_Outro do tipo Avançado."));
    a.feed(event(7, "Executando Dataset com ID ds_RMConsulta do tipo Avançado.", "WARN"));
    b.feed(event(2, "Executando Dataset com ID ds_RMConsulta do tipo Avançado."));
    const merged = createInfoCitationMatcher([norm]);
    merged.absorb(a.partial());
    merged.absorb(b.partial());
    const [g] = merged.result();
    assert.equal(g.count, 2);
    assert.equal(g.firstLine, 2);
    assert.equal(g.firstEpochMs, 2000);
    assert.equal(g.lastEpochMs, 5000);
  });

  test("leitura em paralelo conta igual à leitura contínua", async () => {
    const lines: string[] = [];
    for (let i = 0; i < 3000; i++) {
      const ts = `2026-12-11 10:${String(Math.floor(i / 60) % 60).padStart(2, "0")}:${String(i % 60).padStart(2, "0")},000`;
      lines.push(
        i % 7 === 0
          ? `${ts} INFO  [com.fluig.ds] (default task-${i % 3}) Executando Dataset com ID ds_RMConsulta do tipo Avançado.`
          : i % 11 === 0
            ? `${ts} ERROR [com.fluig.X] (t) Falha ${i}`
            : `${ts} INFO  [com.fluig.Job] (t) Executando tarefa ${i}`,
      );
    }
    const file = asFile(lines.join("\n"));
    const citationNorms = [normalizeLogMessage("Executando Dataset com ID ds_RMConsulta do tipo Avançado.")];
    const sequential = await analyzeLogFile(file, undefined, undefined, { citationNorms });
    const parallel = await analyzeLogFileParallel(file, inProcessRunner(4), undefined, undefined, { minBytes: 0, segments: 9, citationNorms });
    assert.equal(sequential.citedInfo?.[0]?.count, Math.ceil(3000 / 7));
    assert.deepEqual(parallel.citedInfo, sequential.citedInfo);
    assert.deepEqual(parallel.summary, sequential.summary);
  });

  test("sem índice, a análise não traz citedInfo", async () => {
    const res = await analyzeLogFile(asFile("2026-12-11 10:00:00,000 INFO  [c] (t) ok"));
    assert.equal(res.citedInfo, undefined);
  });
});

describe("mensagens documentadas em Problemas conhecidos", () => {
  test("lista o que casa com artigo e deixa de fora o que uma regra já cobre", async () => {
    const { documentedMessages } = await import("@/modules/support/documented-messages");
    const msgA = "ORA-01536: cota de espaço excedida para o tablespace 'FLUIG' ao gravar o documento";
    const msgB = "IJ000604: Throwable while attempting to get a new connection: null: javax.resource.ResourceException: Could not create connection";
    const citation = (text: string, url: string) => ({ level: "ERROR", text, norm: normalizeLogMessage(text), infoOk: true, docs: [{ title: `Artigo ${url}`, url }] });
    const groups = [
      { signature: "a", level: "ERROR" as const, count: 3, sample: msgA, category: "x", exception: null, firstEpochMs: 1, lastEpochMs: 2, firstLine: 10 },
      { signature: "b", level: "ERROR" as const, count: 9, sample: msgB, category: "y", exception: null, firstEpochMs: 1, lastEpochMs: 2, firstLine: 20 },
    ];
    const citations = [citation(msgA, "https://tdn/a"), citation(msgB, "https://tdn/b")];
    const all = documentedMessages(groups, undefined, citations, () => false);
    assert.deepEqual(all.map((d) => d.key), ["b", "a"], "ordenado por ocorrências");
    assert.equal(all[0].docs[0].url, "https://tdn/b");
    const semB = documentedMessages(groups, undefined, citations, (s) => s.startsWith("IJ000604"));
    assert.deepEqual(semB.map((d) => d.key), ["a"], "o que já é problema conhecido não repete");
    assert.deepEqual(documentedMessages(groups, undefined, [], () => false), []);
  });
});
