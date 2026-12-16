import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { analyzeLogFile } from "@/modules/support/stream-reader";
import { analyzeLogFileParallel, inProcessRunner, planSegments } from "@/modules/support/parallel-analysis";
import { findBoundary } from "@/modules/support/parallel-tasks";
import { isEventBoundary } from "@/modules/support/log-parser";

/** Gerador determinístico. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return seed / 2_147_483_648;
  };
}

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

/** Log com tudo o que é difícil de dividir: stack traces longos, stderr, níveis misturados, reinícios. */
function hardLog(seed: number, events: number): string {
  const r = rng(seed);
  const out: string[] = [];
  let t = Date.UTC(2026, 11, 11, 0, 0, 0);
  for (let i = 0; i < events; i++) {
    t += Math.floor(r() * 4_000);
    const d = new Date(t);
    const ts = `2026-12-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())},${pad(d.getUTCMilliseconds(), 3)}`;
    const k = Math.floor(r() * 20);
    const thread = `default task-${Math.floor(r() * 3)}`;
    if (k === 0) {
      out.push(`${ts} ERROR [stderr] (${thread}) java.lang.IllegalStateException: falha ${i % 5}`);
      for (let j = 0; j < 1 + Math.floor(r() * 6); j++) out.push(`${ts} ERROR [stderr] (${thread}) \tat com.fluig.X.m${j}(X.java:${j})`);
      // Continuação de outra thread: não é juntada.
      if (r() < 0.3) out.push(`${ts} ERROR [stderr] (outra) \tat com.fluig.Y.n(Y.java:1)`);
    } else if (k === 1) {
      out.push(`${ts} ERROR [com.fluig.Solr] (${thread}) Error from server at http://10.0.1.22:8983/solr/${i % 3}/update`);
      for (let j = 0; j < 40 + Math.floor(r() * 80); j++) out.push(`\tat org.apache.solr.Client.request${j}(Client.java:${j})`);
    } else if (k === 2) {
      // Mesmo padrão (categoria + mensagem) em níveis diferentes.
      out.push(`${ts} ${r() < 0.5 ? "WARN " : "ERROR"} [com.fluig.Mix] (${thread}) Registro duplicado ignorado`);
    } else if (k === 3) {
      out.push(`${ts} SEVERE [org.apache.pdfbox.Parser] (${thread}) Can't find the object ${i % 9} 0`);
    } else if (k === 4) {
      out.push(`${ts} WARNING [javax.mail] (mailsender-1) expected resource not found`);
    } else if (k === 5 && r() < 0.15) {
      out.push(`${ts} INFO  [org.jboss.as] (MSC service thread) WFLYSRV0050: WildFly stopped in 120ms`);
      out.push(`${ts} ERROR [c] (t) Falha ao iniciar\nCaused by: Communications link failure`);
      out.push(`${ts} INFO  [org.jboss.as] (Controller Boot Thread) WFLYSRV0025: WildFly started in 9000ms`);
    } else if (k === 6) {
      out.push(`${ts} INFO  [com.fluig.BootStrap] (main) fluig.version=1.8.${i % 4}`);
    } else if (k === 7) {
      out.push(`${ts} WARN  [com.fluig.JSChronos] (${thread}) dsCliente${i % 4} executou por ${30 + (i % 50)} segundos`);
    } else if (k === 8) {
      out.push(`${ts} WARN  [com.datasul.DocumentAbstractBO] (w) O arquivo C:Users\rodrigo${i % 3}.png não existe`);
    } else if (k === 9 && r() < 0.05) {
      out.push(`${ts} ERROR [c] (t) java.lang.OutOfMemoryError: Java heap space`);
    } else {
      out.push(`${ts} INFO  [com.fluig.Job${i % 7}] (${thread}) Executando tarefa ${i} ação`);
    }
  }
  return out.join(i2nl(seed));
}
const i2nl = (seed: number) => (seed % 2 === 0 ? "\n" : "\r\n");

const asFile = (text: string) => Object.assign(new Blob([text]), { name: "server.log", lastModified: 1 }) as unknown as File;

describe("análise em paralelo", () => {
  for (const [seed, events, segments] of [
    [1, 4_000, 7],
    [2, 9_000, 13],
    [3, 2_500, 31],
  ] as const) {
    test(`resultado idêntico à leitura contínua (semente ${seed}, ${segments} pedaços)`, async () => {
      const file = asFile(hardLog(seed, events));
      const sequential = await analyzeLogFile(file);
      const parallel = await analyzeLogFileParallel(file, inProcessRunner(4), undefined, undefined, { minBytes: 0, segments });
      assert.ok((await planSegments(file, segments)).length > 3, "precisa de fato dividir o arquivo");
      assert.deepEqual(parallel.summary, sequential.summary);
      assert.deepEqual(parallel.findings, sequential.findings);
      assert.deepEqual(parallel.slowOperations, sequential.slowOperations);
      assert.deepEqual(parallel.occurrences, sequential.occurrences);
      assert.deepEqual(parallel.lineIndex, sequential.lineIndex);
      assert.deepEqual(parallel.keptErrorEvents, sequential.keptErrorEvents);
      assert.equal(parallel.truncatedEvents, sequential.truncatedEvents);
      assert.ok(sequential.summary.availability.restarts.length > 0 || seed === 3);
    });
  }

  test("os cortes caem só em linhas que começam um evento novo", async () => {
    const text = hardLog(7, 3_000);
    const file = asFile(text);
    const bytes = new TextEncoder().encode(text);
    const decoder = new TextDecoder();
    for (const s of await planSegments(file, 25)) {
      if (s.start === 0) continue;
      assert.equal(bytes[s.start - 1], 10, "começa logo após uma quebra de linha");
      const line = decoder.decode(bytes.subarray(s.start, s.start + 300)).split(/\r?\n/)[0];
      assert.ok(isEventBoundary(line), line);
    }
  });

  test("continuação do stderr na mesma thread nunca é ponto de corte", () => {
    assert.equal(isEventBoundary("2026-12-11 00:00:00,000 ERROR [stderr] (t-1) \tat com.X.y(X.java:1)"), false);
    assert.equal(isEventBoundary("2026-12-11 00:00:00,000 ERROR [stderr] (t-1) java.lang.RuntimeException: x"), true);
    assert.equal(isEventBoundary("\tat com.X.y(X.java:1)"), false);
    assert.equal(isEventBoundary("2026-12-11 00:00:00,000 INFO  [c] (t) ok"), true);
  });

  test("arquivo sem fronteira depois do ponto pedido não é dividido ali", async () => {
    const file = asFile("2026-12-11 00:00:00,000 ERROR [c] (t) erro\n" + "\tat x\n".repeat(5_000));
    assert.equal(await findBoundary(file, 100), null);
    const parallel = await analyzeLogFileParallel(file, inProcessRunner(4), undefined, undefined, { minBytes: 0, segments: 8 });
    assert.equal(parallel.summary.totalEvents, 1);
    assert.equal(parallel.keptErrorEvents[0].detail.split("\n").length, 5_000);
  });
});
