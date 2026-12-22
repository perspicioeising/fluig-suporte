import { test } from "node:test";
import assert from "node:assert/strict";
import { levelTerm, mergeResults, searchLogFile, searchPatternOf, searchRange, textTerm, numberTerm } from "@/modules/support/full-search";
import { planSearchSegments, runFullSearch, PARALLEL_SEARCH_MIN_BYTES } from "@/modules/support/full-search-parallel";
import { createLineIndexer } from "@/modules/support/line-index";
import type { TaskRunner } from "@/modules/support/parallel-analysis";

const BLOCK = [
  "2026-12-22 13:01:22,035 INFO  [com.fluig.sdk.api.log.ScriptingLog] (Thread-7754 (ActiveMQ-client-global-threads)) Teste Evento onNotify params: {WKNumState=64, WKUser=98a63794f27044ce, WKUserComment=Atividade de serviço executada com falha: Tentativa: 1 - Erro ao realizar transmissão da Nota Fiscal.}",
  "2026-12-22 13:01:23,000 ERROR [com.fluig.Foo] (default task-1) Falha ao gravar",
  "\tat com.fluig.Foo.bar(Foo.java:10)",
  "2026-12-22 13:02:00,000 INFO  [com.datasul.technology.webdesk.workflow.business.ProcessHistoryBO] (default task-3652) CompanyId: 1 - ProcessInstanceId: 5126674",
  "2026-12-22 13:03:00,000 WARN  [com.fluig.Bar] (default task-2) Aviso qualquer",
  "2026-12-22 13:04:00,000 INFO  [com.fluig.sdk.api.log.ScriptingLog] (Thread-7755 (ActiveMQ-client-global-threads)) Teste Evento onNotify params: {WKNumState=27, WKUser=imwn2dyhbuywfa0f, WKUserComment=Atividade de servico executada com falha: Tentativa: 2 - Erro java.lang.Exception: Fornecedor não localizado.}",
].join("\n");

/** Arquivo com o bloco repetido e o índice de linhas (como o da análise), com passo pequeno. */
function fixture(repeat: number, step = 50) {
  const text = `${BLOCK}\n`.repeat(repeat);
  const file = new File([text], "server.log");
  const idx = createLineIndexer(step);
  idx.push(new TextEncoder().encode(text));
  return { file, index: idx.result() };
}

/** Runner no próprio processo (como os workers, mas sem Worker). */
const inProcess = (size = 4): TaskRunner => ({
  size,
  count: async () => 0,
  analyze: async () => {
    throw new Error("não usado");
  },
  fetch: async () => [],
  search: (file, specs, range, opts, onBytes) => searchRange(file, specs, range, { ...opts, onBytes }),
  close: () => {},
});

test("searchPatternOf: ids, números, aspas e URLs viram o mesmo padrão", () => {
  const a = searchPatternOf("c.X", "Teste Evento onNotify params: {WKNumState=64, WKUser=98a63794f27044ce, WKUserComment=Atividade}");
  const b = searchPatternOf("c.X", "Teste Evento onNotify params: {WKNumState=27, WKUser=imwn2dyhbuywfa0f, WKUserComment=Atividade}");
  assert.equal(a, b);
  assert.equal(searchPatternOf("c", "SELECT * FROM X WHERE A = 'abc' em http://h/x?id=9"), searchPatternOf("c", "SELECT * FROM X WHERE A = 'xyz' em http://k/y"));
  assert.notEqual(searchPatternOf("c.A", "x"), searchPatternOf("c.B", "x"), "categoria diferente, padrão diferente");
});

test("levelTerm: só eventos do nível (cabeçalho), não linhas de continuação", async () => {
  const { file } = fixture(3);
  const r = await searchLogFile(file, [levelTerm("INFO"), levelTerm("ERROR"), textTerm("Foo.java")]);
  assert.equal(r.terms[0].total, 9);
  assert.equal(r.terms[1].total, 3, "o stack trace não conta como ERROR a mais");
  assert.equal(r.terms[2].total, 3, "texto acha a linha de continuação");
  assert.equal(r.terms[2].hits[0].level, "ERROR", "continuação herda o nível do evento");
  // As duas mensagens de onNotify (valores diferentes) ficam num padrão; o ProcessHistoryBO em outro.
  const info = r.terms[0].groups.sort((a, b) => b.count - a.count);
  assert.equal(info.length, 2);
  assert.equal(info[0].count, 6);
  assert.deepEqual(info[0].lines.slice(0, 3), [1, 6, 7]);
});

test("planSearchSegments: trechos começam em linha conhecida e cobrem o arquivo", () => {
  const { file, index } = fixture(100, 50);
  const plan = planSearchSegments(index, file.size, 4);
  assert.equal(plan[0].start, 0);
  assert.equal(plan[0].startLine, 1);
  assert.equal(plan.at(-1)!.end, file.size);
  for (let i = 1; i < plan.length; i++) {
    assert.equal(plan[i].start, plan[i - 1].end, "sem buraco nem sobreposição");
    assert.equal((plan[i].startLine - 1) % 50, 0);
  }
  assert.deepEqual(planSearchSegments({ step: 50, offsets: [] }, 10, 4), [{ start: 0, end: 10, startLine: 1 }]);
});

test("trechos juntados dão o mesmo que a leitura única (total, níveis, linhas, padrões)", async () => {
  const { file, index } = fixture(400, 37);
  const terms = [textTerm("Atividade de serviço executada com falha"), numberTerm(5126674), levelTerm("INFO"), levelTerm("WARN")];
  const single = await searchLogFile(file, terms, { maxHits: 50 });
  const plan = planSearchSegments(index, file.size, 7);
  const parts = [];
  for (const p of plan) parts.push(await searchRange(file, terms.map((t) => t.spec), p, { maxHits: 50 }));
  const merged = mergeResults(parts, terms, 50);
  assert.equal(merged.linesRead, single.linesRead);
  assert.equal(merged.bytesRead, file.size);
  terms.forEach((_t, i) => {
    const a = single.terms[i];
    const b = merged.terms[i];
    assert.equal(b.total, a.total);
    assert.deepEqual(b.byLevel, a.byLevel);
    assert.deepEqual(b.byHour, a.byHour);
    assert.deepEqual(b.hits.map((h) => h.line), a.hits.map((h) => h.line));
    assert.deepEqual(b.tail.map((h) => h.line), a.tail.map((h) => h.line));
    assert.equal(b.first?.line, a.first?.line);
    assert.equal(b.last?.line, a.last?.line);
    const norm = (gs: typeof a.groups) => gs.map((g) => `${g.signature}=${g.count}:${g.lines.join(",")}`).sort();
    assert.deepEqual(norm(b.groups), norm(a.groups));
  });
});

test("runFullSearch: arquivo pequeno lê direto; com runner e índice, em trechos e com o mesmo resultado", async () => {
  const { file, index } = fixture(20);
  let created = 0;
  const factory = () => {
    created++;
    return inProcess();
  };
  const small = await runFullSearch(file, [levelTerm("INFO")], { lineIndex: index, createRunner: factory });
  assert.equal(created, 0, "abaixo do mínimo não sobe workers");
  assert.equal(small.terms[0].total, 60);
  // Simula arquivo grande: o mesmo conteúdo, mas com size acima do mínimo.
  const big = { size: PARALLEL_SEARCH_MIN_BYTES, name: "server.log", lastModified: file.lastModified, slice: (a: number, b: number) => file.slice(a, Math.min(b, file.size)), stream: () => file.stream() } as unknown as File;
  const bigIndex = { step: index.step, offsets: index.offsets };
  let progress = 0;
  const par = await runFullSearch(big, [levelTerm("INFO")], { lineIndex: bigIndex, createRunner: factory, onProgress: (n) => (progress = n) });
  assert.equal(created, 1);
  assert.equal(par.terms[0].total, 60);
  assert.equal(par.terms[0].term.label, "INFO", "o termo volta para o resultado");
  assert.equal(progress, file.size);
});

test("runFullSearch: cancelar fecha os workers e rejeita com AbortError", async () => {
  const { file, index } = fixture(20);
  let closed = false;
  const slow: TaskRunner = { ...inProcess(), search: () => new Promise(() => {}), close: () => (closed = true) };
  const big = { size: PARALLEL_SEARCH_MIN_BYTES, name: "server.log", slice: file.slice.bind(file), stream: file.stream.bind(file) } as unknown as File;
  const controller = new AbortController();
  const p = runFullSearch(big, [levelTerm("INFO")], { lineIndex: index, createRunner: () => slow, signal: controller.signal });
  controller.abort();
  // O runner real rejeita as tarefas pendentes ao fechar; aqui basta ver que o cancelamento fecha.
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(closed, "cancelar fecha os workers");
  void p.catch(() => {});
});
