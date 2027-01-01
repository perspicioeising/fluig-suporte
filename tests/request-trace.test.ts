import { test } from "node:test";
import assert from "node:assert/strict";
import { pickRuns, renderRun, renderTraceSection, requestFacts, runRange, traceRuns, type TraceRun } from "../src/modules/support/chat/request-trace";
import { renderEvent } from "../src/modules/support/chat/context";
import { logRetrievalHint } from "../src/modules/support/chat/prompt";
import type { SearchHit } from "../src/modules/support/full-search";

const T = "default task-3015";
const hit = (line: number, sec: number, level: SearchHit["level"] = "INFO", thread = T): SearchHit => ({
  line,
  epochMs: Date.UTC(2026, 11, 22, 10, 0, sec),
  timestamp: `2026-12-22T10:00:${String(sec).padStart(2, "0")}`,
  level,
  category: "com.fluig",
  thread,
  text: "x",
});

test("execuções: mesma thread e perto no tempo juntam; outra thread ou muito depois separam", () => {
  const runs = traceRuns([hit(10, 0), hit(12, 1), hit(15, 2, "INFO", "default task-1"), hit(5000, 59)]);
  assert.equal(runs.length, 2);
  assert.deepEqual(runs[0].hitLines, [10, 12, 5000]);
  const far = traceRuns([hit(10, 0), { ...hit(20, 0), epochMs: Date.UTC(2026, 11, 22, 11, 0, 0) }]);
  assert.equal(far.length, 2);
});

test("escolha: execuções com erro primeiro, depois as mais recentes, na ordem do arquivo", () => {
  const runs: TraceRun[] = [
    { thread: "a", fromLine: 1, toLine: 2, startMs: 0, endMs: 0, hitLines: [1], problem: false },
    { thread: "b", fromLine: 10, toLine: 12, startMs: 0, endMs: 0, hitLines: [10], problem: true },
    { thread: "c", fromLine: 50, toLine: 55, startMs: 0, endMs: 0, hitLines: [50], problem: false },
  ];
  assert.deepEqual(pickRuns(runs, 2).map((r) => r.thread), ["b", "c"]);
  assert.deepEqual(runRange(runs[1]), { from: 8, to: 612 });
});

test("fatos da linha da solicitação", () => {
  const f = requestFacts([
    "2026-12-22 10:00:00,100 INFO  [com.datasul.technology.webdesk.workflow.business.WorkflowBO] (default task-3015) [Solicitação: 5243583] - Processo: cadastroMedico - versão: 55 - Usuário Executor : 2becd228c6184986b837697660d10481 - Gestor : Não - Substituto : Não - Estado atual : 4 - Estado destino : 430 - Executando evento: beforeStateEntry",
  ]);
  assert.deepEqual(f, { process: "cadastroMedico", version: "55", user: "2becd228c6184986b837697660d10481", fromState: "4", toState: "430", event: "beforeStateEntry" });
});

const LOG = [
  "2026-12-22 10:00:00,100 INFO  [com.datasul.technology.webdesk.workflow.business.WorkflowBO] (default task-3015) [Solicitação: 5243583] - Processo: cadastroMedico - versão: 55 - Estado atual : 4 - Estado destino : 430 - Executando evento: beforeStateEntry",
  "2026-12-22 10:00:00,120 INFO  [outra.Coisa] (default task-9) linha de outra thread",
  "2026-12-22 10:00:00,130 INFO  [com.fluig.customappkey.Keyring] (default task-3015) Validando CRM do medico",
  "2026-12-22 10:00:00,200 ERROR [com.datasul.technology.webdesk.workflow.engine.ProcessWorkflowEngine] (default task-3015) Erro ao executar evento beforeStateEntry",
  "com.datasul.technology.webdesk.customization.CustomizationException: TypeError: Cannot read property \"value\" from null",
  "\tat com.datasul.technology.webdesk.customization.CustomizationManagerImpl.invokeFunction(CustomizationManagerImpl.java:100)",
  "\tat com.datasul.technology.webdesk.customization.CustomizationManagerImpl.invoke(CustomizationManagerImpl.java:80)",
  "\tat com.datasul.technology.webdesk.workflow.engine.ProcessWorkflowEngine.run(ProcessWorkflowEngine.java:10)",
  "\tat org.mozilla.javascript.gen.workflow_cadastroMedico_beforeStateEntry_1._c_beforeStateEntry_1(beforeStateEntry:23)",
  "Caused by: org.mozilla.javascript.EcmaError: TypeError: Cannot read property \"value\" from null (workflow.cadastroMedico.beforeStateEntry#23)",
  "\tat org.mozilla.javascript.ScriptRuntime.constructError(ScriptRuntime.java:3785)",
  "\t... 120 more",
];

test("rastro: só a thread da solicitação, causa raiz, linha do script e fatos", () => {
  const run: TraceRun = { thread: T, fromLine: 100, toLine: 100, startMs: 0, endMs: 200, hitLines: [100], problem: false };
  const r = renderRun(run, 100, LOG, 10_000);
  assert.doesNotMatch(r.text, /outra thread/);
  assert.match(r.text, /\[L100\] 10:00:00 INFO \[WorkflowBO\] \[Solicitação: 5243583\]/);
  assert.match(r.text, /\[L102\] 10:00:00 INFO \[Keyring\] · Validando CRM/);
  assert.match(r.text, /↳ \[L109\] Caused by: org\.mozilla\.javascript\.EcmaError/);
  assert.match(r.text, /\[L108\].*beforeStateEntry:23\)  ← script/);
  assert.equal(r.text.split("\n").filter((l) => /^\s+at com\.datasul/.test(l)).length, 2, "só as 2 primeiras linhas 'at' que não são do script");
  assert.doesNotMatch(r.text, /\.\.\. 120 more/);
  assert.equal(r.facts.event, "beforeStateEntry");
  const section = renderTraceSection("da solicitação 5243583", [{ run, ...r }], 3);
  assert.match(section, /^## Rastro da solicitação 5243583/);
  assert.match(section, /Fatos gravados pelo Fluig: processo cadastroMedico versão 55 · estado atual 4 · estado destino 430 · evento beforeStateEntry\./);
  assert.match(section, /Execuções com o termo no log: 3/);
  assert.equal(logRetrievalHint(section), "evento beforeStateEntry TypeError EcmaError eventos de processo customização script");
});

test("rastro respeita o espaço e avisa que foi cortado", () => {
  const run: TraceRun = { thread: T, fromLine: 100, toLine: 100, startMs: 0, endMs: 0, hitLines: [100], problem: false };
  const r = renderRun(run, 100, LOG, 300);
  assert.ok(r.text.length <= 300);
  assert.equal(r.truncated, true);
});

test("evento: mantém a ÚLTIMA Caused by (causa raiz) e a linha do script", () => {
  const detail = [
    "Caused by: a.A: um",
    "Caused by: b.B: dois",
    "Caused by: c.C: tres",
    "Caused by: d.D: quatro",
    "Caused by: e.E: raiz",
    "\tat org.mozilla.javascript.gen.x(validateForm:12)",
  ].join("\n");
  const text = renderEvent({ line: 1, epochMs: 0, timestamp: "2026-12-22T10:00:00", level: "ERROR", category: "c", thread: "t", message: "falhou", detail });
  assert.match(text, /a\.A: um/);
  assert.match(text, /e\.E: raiz/);
  assert.doesNotMatch(text, /b\.B: dois/);
  assert.match(text, /validateForm:12\)  ← script/);
});

test("stack trace pelo stderr (cada 'at' com cabeçalho): mesma regra do stack trace comum", () => {
  const h = (s: string) => `2026-12-22 07:11:25,100 ERROR [stderr] (${T}) ${s}`;
  const lines = [
    `2026-12-22 07:11:25,000 WARN  [x.WorkflowBO] (${T}) [Solicitação: 5243479] - Estado do processo não envia notificação`,
    h("com.fluig.sdk.api.common.SDKException: Esta ação está sendo realizada por outra pessoa."),
    h("at com.fluig.sdk.service.WorkflowServiceImpl.assumeProcessTask(WorkflowServiceImpl.java:406)"),
    h("at com.fluig.sdk.service.WorkflowServiceImpl.assumeProcessTasks(WorkflowServiceImpl.java:450)"),
    h("at org.jboss.invocation.InterceptorContext.proceed(InterceptorContext.java:422)"),
    h("at org.jboss.invocation.InterceptorContext.proceed(InterceptorContext.java:422)"),
    h("at org.mozilla.javascript.gen.workflow_x_servicetask12_1._c_servicetask12_1(servicetask12:31)"),
    h("Caused by: com.fluig.foundation.lock.api.exception.FDNLockFeatureAlreadyLocked: em uso"),
    `2026-12-22 07:11:25,200 INFO  [y.Outro] (${T}) depois`,
  ];
  const run: TraceRun = { thread: T, fromLine: 1, toLine: 1, startMs: 0, endMs: 0, hitLines: [1], problem: true };
  const r = renderRun(run, 1, lines, 10_000).text;
  assert.match(r, /\[L2\] 07:11:25 ERROR \[stderr\] · com\.fluig\.sdk\.api\.common\.SDKException/);
  assert.equal(r.split("\n").filter((l) => /^\s+at org\.jboss/.test(l)).length, 0, "framework além das 2 primeiras fica de fora");
  assert.match(r, /\[L7\].*servicetask12:31\)  ← script/);
  assert.match(r, /↳ \[L8\] Caused by: .*FDNLockFeatureAlreadyLocked/);
  assert.match(r, /\[L9\] 07:11:25 INFO \[Outro\] · depois/);
});
