import { test } from "node:test";
import assert from "node:assert/strict";
import { coversRequest, createMatcher, matchRetainedEvents, nearestMovement, queryFromReport, wallClockEpoch } from "../src/modules/inspector/log-link";
import { parseLogHead, type LogEvent } from "../src/modules/support/log-parser";
import type { RequestReport } from "../src/modules/inspector/request";

// Datas no formato real do Fluig (UTC, "+0000"); o log está em Brasília (UTC−3).
const BRT = -180;
const report = {
  id: 8642,
  processId: "FVGD-1217",
  startDate: "2026-11-24T14:44:00.000+0000",
  endDate: null,
  history: [
    { type: "MOVEMENT", movementSequence: 2, date: "2026-11-24T14:44:30.000+0000", user: { code: "adm", name: "Admin" }, from: { sequence: 1, name: "Início", bpmnType: null }, to: { sequence: 2, name: "Aprovar", bpmnType: null }, text: null, byManager: false },
    { type: "OBSERVATION", movementSequence: 2, date: "2026-11-24T15:00:00.000+0000", user: null, from: null, to: null, text: "ok", byManager: false },
  ],
} as unknown as RequestReport;

test("log: data da API (UTC) vira o relógio de parede do log no fuso escolhido", () => {
  assert.equal(wallClockEpoch("2026-11-24T14:44:49.128+0000", BRT), Date.UTC(2026, 10, 24, 11, 44, 49, 128));
  assert.equal(wallClockEpoch("2026-11-24T14:44:49Z", 0), Date.UTC(2026, 10, 24, 14, 44, 49));
  assert.equal(wallClockEpoch("2026-11-24T11:44:30.000-03:00", BRT), Date.UTC(2026, 10, 24, 11, 44, 30));
  assert.equal(wallClockEpoch("2026-11-24T11:44:30.5-03:00", BRT), Date.UTC(2026, 10, 24, 11, 44, 30, 500));
  // Sem deslocamento: usa a hora escrita.
  assert.equal(wallClockEpoch("2026-11-24T11:44:30", BRT), Date.UTC(2026, 10, 24, 11, 44, 30));
  assert.equal(wallClockEpoch(null, BRT), null);
  assert.equal(wallClockEpoch("lixo", BRT), null);
});

test("log: consulta usa abertura e movimentações, não observações", () => {
  const q = queryFromReport(report, BRT);
  assert.equal(q.movements.length, 2);
  assert.equal(q.movements[0].epochMs, Date.UTC(2026, 10, 24, 11, 44));
  assert.match(q.movements[1].label, /Início → Aprovar \(Admin\)/);
});

test("log: número da solicitação sem falso positivo com medidas e outros números", () => {
  const m = createMatcher(queryFromReport(report, BRT));
  assert.equal(m.match("processInstanceId=8642 movido", null)?.kind, "solicitacao");
  assert.equal(m.match("Solicitação 8642: erro no evento", null)?.kind, "solicitacao");
  assert.equal(m.match("executou em 18642 ms", null), null);
  assert.equal(m.match("render executou em 8642 ms", null), null);
  assert.equal(m.match("leu 8642 registros", null), null);
  assert.equal(m.match("tempo 8642.5 s", null), null);
  assert.equal(m.match("card 86421", null), null);
  assert.equal(m.match("erro no processo FVGD-1217", null)?.kind, "processo");
  assert.equal(m.match("processo FVGD-12170", null), null);
});

test("log: erro a até 2 min de uma movimentação entra como 'perto'", () => {
  const q = queryFromReport(report, BRT);
  const m = createMatcher(q);
  const head = parseLogHead("2026-11-24 11:45:10,000 ERROR [com.fluig] (default task-1) NullPointerException")!;
  assert.equal(m.match("NullPointerException", head)?.kind, "perto");
  const far = parseLogHead("2026-11-24 11:50:00,000 ERROR [com.fluig] (default task-1) outra coisa")!;
  assert.equal(m.match("outra coisa", far), null);
  const info = parseLogHead("2026-11-24 11:45:10,000 INFO [com.fluig] (default task-1) tudo certo")!;
  assert.equal(m.match("tudo certo", info), null);
  assert.equal(nearestMovement(q.movements, Date.UTC(2026, 10, 24, 11, 44, 10))?.label, "Abertura da solicitação");
  assert.match(nearestMovement(q.movements, Date.UTC(2026, 10, 24, 11, 44, 25))?.label ?? "", /Aprovar/);
});

test("log: sem o arquivo, procura nos erros guardados", () => {
  const ev = (line: number, message: string): LogEvent => ({ timestamp: "2026-11-24T09:00:00.000", epochMs: Date.UTC(2026, 10, 24, 9), level: "ERROR", category: "x", thread: "t", message, detail: "", line });
  const hits = matchRetainedEvents([ev(20, "falhou WKNumProces 8642"), ev(10, "nada a ver")], queryFromReport(report, BRT));
  assert.equal(hits.length, 1);
  assert.equal(hits[0].line, 20);
});

test("log: avisa quando o período do log não cobre a solicitação", () => {
  const q = queryFromReport(report, BRT);
  assert.equal(coversRequest(Date.UTC(2026, 10, 25), Date.UTC(2026, 10, 26), q), false);
  assert.equal(coversRequest(Date.UTC(2026, 10, 24), Date.UTC(2026, 10, 25), q), true);
  assert.equal(coversRequest(null, null, q), null);
});
