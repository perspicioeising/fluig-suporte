import { test } from "node:test";
import assert from "node:assert/strict";
import { parseLog } from "@/modules/support/log-parser";
import { buildLogChatContext, renderRequestHits, requestIdsIn, type RequestLogHits } from "@/modules/support/chat/context";
import { scanLogForRequest } from "@/modules/inspector/log-link-scan";
import type { EvidencePackage } from "@/modules/support/evidence";

// Linhas reais (anonimizadas) do caso relatado: a solicitação só aparece em INFO.
const LOG = [
  "2026-12-22 14:31:13,221 INFO  [com.datasul.technology.webdesk.workflow.business.ProcessHistoryBO] (default task-3652) CompanyId: 1 - ProcessInstanceId: 5126674",
  "2026-12-22 14:31:13,230 INFO  [com.datasul.technology.webdesk.workflow.business.ProcessHistoryBO] (default task-3652) CompanyId: 1 - ProcessInstanceId: 5126674 - status: 4",
  "2026-12-22 14:31:14,001 ERROR [com.fluig.sdk.api.log.ScriptingLog] (default task-3652) Falha ao consultar o fornecedor no dataset ds_fornecedor",
  "2026-12-22 14:40:00,000 ERROR [com.fluig.sdk.api.log.ScriptingLog] (default task-9999) Outro erro sem relação",
  "2026-12-22 14:46:11,830 INFO  [com.totvs.technology.foundation.dataset.DatasetBO] (default task-3695) Query time: 8642 ms",
  "2026-12-22 14:46:12,602 INFO  [com.datasul.technology.webdesk.workflow.business.WorkflowBO] (default task-3681) CompanyId: 1 - ProcessInstanceId: 5126674",
].join("\n");

const QUESTION =
  "Estou com a solicitação: 5126674 com o erro no fluig: Atividade de serviço executada com falha: Tentativa: 1 - Erro java.lang.Exception: Fornecedor não localizado. - Tempo de Execução 2 s";

test("requestIdsIn: número depois de 'solicitação', '#' ou solto; ignora horário, medida e data", () => {
  assert.deepEqual(requestIdsIn(QUESTION), [5126674]);
  assert.deepEqual(requestIdsIn("o que houve com a #4521 e o processo 98765?"), [4521, 98765]);
  assert.deepEqual(requestIdsIn("5126674"), [5126674]);
  assert.deepEqual(requestIdsIn("erro às 14:31:13 de 22/12/2026, query de 864200 ms, versão 1.8.2"), []);
  assert.deepEqual(requestIdsIn("solicitações 111111, 222222 e 333333"), [111111, 222222], "no máximo duas");
});

test("scanLogForRequest: acha as linhas INFO no arquivo inteiro e respeita o prazo", async () => {
  const file = new File([LOG], "server.log");
  const res = await scanLogForRequest(file, { requestId: 5126674, processId: null, movements: [] });
  assert.deepEqual(res.matches.map((m) => m.line), [1, 2, 6]);
  assert.equal(res.truncated, false);
  // Prazo já vencido em arquivo com mais de uma leitura: para e diz onde parou.
  const parts = Array.from({ length: 50 }, () => new TextEncoder().encode(`${LOG}\n`));
  const big = {
    size: parts.reduce((n, p) => n + p.byteLength, 0),
    stream: () => new ReadableStream<Uint8Array>({ pull(c) { const p = parts.shift(); if (p) c.enqueue(p); else c.close(); } }),
  } as unknown as File;
  const partial = await scanLogForRequest(big, { requestId: 5126674, processId: null, movements: [] }, undefined, undefined, Date.now() - 1);
  assert.equal(partial.truncated, true);
  assert.equal(partial.stoppedAtLine, 6, "parou depois da primeira leitura");
});

test("renderRequestHits: linhas da solicitação e o erro da mesma thread a até 2 min", async () => {
  const { events } = parseLog(LOG);
  const res = await scanLogForRequest(new File([LOG], "server.log"), { requestId: 5126674, processId: null, movements: [] });
  const hits: RequestLogHits = { id: 5126674, lines: res.matches.map((m) => ({ line: m.line, timestamp: m.timestamp, level: m.level, text: m.text })), source: "arquivo", truncated: false };
  const text = renderRequestHits(hits, events);
  assert.match(text, /solicitação 5126674 \(busca no arquivo inteiro, em todos os níveis, inclusive INFO\)/);
  assert.match(text, /^3 linha\(s\); todas abaixo\.$/m);
  assert.match(text, /^\[L1\] 2026-12-22 14:31:13,221 INFO .*ProcessInstanceId: 5126674$/m);
  assert.match(renderRequestHits({ ...hits, lines: [{ line: 9, timestamp: "2026-12-22T14:31:14.001", level: "ERROR", text: "\tat x.y(Z.java:1) 5126674" }] }, []), /\[L9\] 2026-12-22 14:31:14 at x\.y/, "continuação ganha o horário do evento");
  assert.match(text, /\[L6\]/);
  assert.match(text, /mesma thread[\s\S]*\[L3\][\s\S]*ds_fornecedor/, "erro da task-3652 logo depois da abertura");
  assert.ok(!/\[L4\]/.test(text), "erro de outra thread fica de fora");
});

test("renderRequestHits: diz quando nada foi achado e quando a busca foi parcial", () => {
  assert.match(renderRequestHits({ id: 42424, lines: [], source: "arquivo", truncated: false }, []), /arquivo inteiro[\s\S]*Nenhuma linha cita 42424\./);
  assert.match(renderRequestHits({ id: 42424, lines: [], source: "guardados", truncated: false }, []), /só nos erros e avisos guardados/);
  assert.match(renderRequestHits({ id: 42424, lines: [], source: "arquivo", truncated: true, stoppedAtLine: 900 }, []), /até a linha 900/);
});

test("buildLogChatContext: a seção da solicitação entra no contexto", () => {
  const pkg: EvidencePackage = { logAnalysis: null, configs: [], correlations: [] };
  const ctx = buildLogChatContext(pkg, QUESTION, [{ id: 5126674, lines: [], source: "arquivo", truncated: false }]);
  assert.match(ctx, /Linhas do log que citam a solicitação 5126674/);
});
