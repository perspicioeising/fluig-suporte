import { test } from "node:test";
import assert from "node:assert/strict";
import { parseLog } from "@/modules/support/log-parser";
import { buildLogChatContext, renderSearchSection, requestIdsIn, searchPhrasesIn, searchRetained } from "@/modules/support/chat/context";
import { fold, numberTerm, searchLogFile, textTerm } from "@/modules/support/full-search";
import type { EvidencePackage } from "@/modules/support/evidence";

// Linhas reais (anonimizadas) dos casos relatados: a solicitação e a mensagem do evento só aparecem em INFO.
const LOG = [
  "2026-12-22 13:01:22,035 INFO  [com.fluig.sdk.api.log.ScriptingLog] (Thread-7754 (ActiveMQ-client-global-threads)) Teste Evento onNotify params: {WKNumState=64, WKUserComment=Atividade de serviço executada com falha: Tentativa: 1 - Erro java.lang.Exception: Erro ao realizar transmissão da Nota Fiscal.}",
  "2026-12-22 14:31:13,221 INFO  [com.datasul.technology.webdesk.workflow.business.ProcessHistoryBO] (default task-3652) CompanyId: 1 - ProcessInstanceId: 5126674",
  "2026-12-22 14:31:13,230 INFO  [com.datasul.technology.webdesk.workflow.business.ProcessHistoryBO] (default task-3652) CompanyId: 1 - ProcessInstanceId: 5126674 - status: 4",
  "2026-12-22 14:31:14,001 ERROR [com.fluig.sdk.api.log.ScriptingLog] (default task-3652) Falha ao consultar o fornecedor no dataset ds_fornecedor",
  "2026-12-22 14:40:00,000 ERROR [com.fluig.sdk.api.log.ScriptingLog] (default task-9999) Outro erro sem relação",
  "2026-12-22 14:46:11,830 INFO  [com.totvs.technology.foundation.dataset.DatasetBO] (default task-3695) Query time: 8642 ms",
  "2026-12-22 14:46:12,602 INFO  [com.datasul.technology.webdesk.workflow.business.WorkflowBO] (default task-3681) CompanyId: 1 - ProcessInstanceId: 5126674",
  "2026-12-22 14:47:00,000 INFO  [com.fluig.sdk.api.log.ScriptingLog] (Thread-7755 (ActiveMQ-client-global-threads)) Teste Evento onNotify params: {WKNumState=64, WKUserComment=Atividade de servico executada com falha: Tentativa: 2 - Erro java.lang.Exception: Fornecedor não localizado.}",
].join("\n");

const Q1 =
  "Estou com a solicitação: 5126674 com o erro no fluig: Atividade de serviço executada com falha: Tentativa: 1 - Erro java.lang.Exception: Fornecedor não localizado. - Tempo de Execução 2 s";
const Q2 = "quantas mensagens relacionados a isso vc identifica no log?  Atividade de serviço executada com falha";

test("requestIdsIn: número depois de 'solicitação', '#' ou solto; ignora horário, medida e data", () => {
  assert.deepEqual(requestIdsIn(Q1), [5126674]);
  assert.deepEqual(requestIdsIn("o que houve com a #4521 e o processo 98765?"), [4521, 98765]);
  assert.deepEqual(requestIdsIn("5126674"), [5126674]);
  assert.deepEqual(requestIdsIn("erro às 14:31:13 de 22/12/2026, query de 864200 ms, versão 1.8.2"), []);
  assert.deepEqual(requestIdsIn("solicitações 111111, 222222 e 333333"), [111111, 222222], "no máximo duas");
});

test("searchPhrasesIn: trechos de log da pergunta; conversa e número solto ficam de fora", () => {
  const p1 = searchPhrasesIn(Q1);
  assert.ok(p1.includes("Atividade de serviço executada com falha"), p1.join(" | "));
  assert.ok(p1.includes("Fornecedor não localizado"), p1.join(" | "));
  assert.ok(p1.includes("java.lang.Exception"), p1.join(" | "));
  assert.ok(!p1.some((p) => /^Estou com|5126674 com o erro/.test(p)), p1.join(" | "));
  assert.deepEqual(searchPhrasesIn(Q2), ["Atividade de serviço executada com falha"]);
  assert.deepEqual(searchPhrasesIn('procure "Erro ao realizar transmissão"'), ["Erro ao realizar transmissão"]);
  assert.deepEqual(searchPhrasesIn("você consegue identificar registros no log da solicitação 5126674"), []);
});

test("searchLogFile: todos os níveis, sem diferenciar acento; total, níveis, hora e categorias", async () => {
  const file = new File([LOG], "server.log");
  const r = await searchLogFile(file, [numberTerm(5126674), textTerm("Atividade de serviço executada com falha"), textTerm("8642")]);
  const [num, msg, measure] = r.terms;
  assert.deepEqual(num.hits.map((h) => h.line), [2, 3, 7]);
  assert.equal(num.byLevel.INFO, 3);
  assert.equal(msg.total, 2, "'servico' sem acento também conta");
  assert.equal(msg.byCategory["com.fluig.sdk.api.log.ScriptingLog"], 2);
  assert.deepEqual(msg.byHour, { "2026-12-22T13": 1, "2026-12-22T14": 1 });
  assert.equal(msg.hits[0].thread, "Thread-7754 (ActiveMQ-client-global-threads)");
  assert.equal(measure.total, 1, "texto livre acha o número em qualquer lugar");
  assert.equal(numberTerm(8642).test(LOG.split("\n")[5], ""), false, "como número, medida não conta");
  assert.equal(r.stoppedAtLine, undefined);
  assert.equal(fold("Serviço ÇÃO"), "servico cao");
});

test("searchLogFile: prazo vencido para depois da primeira leitura; guarda as primeiras e as últimas", async () => {
  const parts = Array.from({ length: 50 }, () => new TextEncoder().encode(`${LOG}\n`));
  const stream = () => new ReadableStream<Uint8Array>({ pull(c) { const p = parts.shift(); if (p) c.enqueue(p); else c.close(); } });
  const big = { size: parts.reduce((n, p) => n + p.byteLength, 0), name: "server.log", stream, slice: () => ({ stream }) } as unknown as File;
  const partial = await searchLogFile(big, [numberTerm(5126674)], { deadline: Date.now() - 1 });
  assert.equal(partial.stoppedAtLine, 8);
  const many = new File([`${LOG}\n`.repeat(30)], "server.log");
  const full = await searchLogFile(many, [numberTerm(5126674)], { maxHits: 10 });
  assert.equal(full.terms[0].total, 90);
  assert.equal(full.terms[0].hits.length, 10);
  assert.equal(full.terms[0].tail.length, 15);
  assert.equal(full.terms[0].last?.line, 30 * 8 - 1);
});

test("renderSearchSection: total exato (não o da amostra), por hora, amostra variada e erro da mesma thread", async () => {
  const { events } = parseLog(LOG);
  const many = `${LOG}\n`.repeat(40);
  const r = await searchLogFile(new File([many], "server.log"), [numberTerm(5126674), textTerm("Atividade de serviço executada com falha")]);
  const num = renderSearchSection({ result: r.terms[0], source: "arquivo" }, events);
  assert.match(num, /^## Busca no log por o número 5126674 \(arquivo inteiro, todos os níveis, inclusive INFO\)$/m);
  assert.match(num, /^120 linha\(s\) contêm o número 5126674: INFO 120\.$/m);
  assert.match(num, /Por hora: 14h: 120\./);
  assert.match(num, /mesma thread[\s\S]*\[L4\][\s\S]*ds_fornecedor/, "erro da task-3652 logo depois da abertura");
  assert.ok(!/\[L5\]/.test(num), "erro de outra thread fica de fora");
  const msg = renderSearchSection({ result: r.terms[1], source: "arquivo" }, events);
  assert.match(msg, /^80 linha\(s\)/m);
  const sample = msg.split("\n").filter((l) => l.startsWith("[L"));
  assert.ok(sample.length <= 30);
  assert.ok(sample.some((l) => /Nota Fiscal/.test(l)) && sample.some((l) => /Fornecedor/.test(l)), "os dois formatos de mensagem aparecem");
});

test("renderSearchSection: nada achado, busca parcial e só nos guardados", () => {
  const none = { term: textTerm("xyz abc"), total: 0, byLevel: {}, byHour: {}, byCategory: {}, first: null, last: null, hits: [], tail: [], groups: [], ungrouped: 0 };
  assert.match(renderSearchSection({ result: none, source: "arquivo" }, []), /arquivo inteiro[\s\S]*Nenhuma linha contém "xyz abc"/);
  assert.match(renderSearchSection({ result: none, source: "arquivo", stoppedAtLine: 900 }, []), /lido até a linha 900/);
  assert.match(renderSearchSection({ result: none, source: "arquivo", readPercent: 42 }, []), /42% do arquivo lido; .*parciais/);
  const { events } = parseLog(LOG);
  const [kept] = searchRetained(events.filter((e) => e.level !== "INFO"), [textTerm("fornecedor")]);
  assert.equal(kept.total, 1);
  assert.match(renderSearchSection({ result: kept, source: "guardados" }, []), /só nos erros e avisos guardados/);
});

test("buildLogChatContext: as seções de busca entram no contexto", () => {
  const pkg: EvidencePackage = { logAnalysis: null, configs: [], correlations: [] };
  const none = { term: numberTerm(5126674), total: 0, byLevel: {}, byHour: {}, byCategory: {}, first: null, last: null, hits: [], tail: [], groups: [], ungrouped: 0 };
  const ctx = buildLogChatContext(pkg, Q1, [{ result: none, source: "arquivo" }]);
  assert.match(ctx, /Busca no log por o número 5126674/);
});
