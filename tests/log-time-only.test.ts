import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { assumedLogDate, ChunkedLogParser, isEventBoundary, parseLog, parseLogHead } from "@/modules/support/log-parser";
import { analyzeLogFile } from "@/modules/support/stream-reader";
import { analyzeLogFileParallel, inProcessRunner } from "@/modules/support/parallel-analysis";

// Padrão do WildFly que grava só a hora (rotação diária): a data não está na linha.
const TIME_ONLY = [
  "15:27:25,727 INFO  [com.datasul.technology.webdesk.dataset.business.DatasetBO] (default task-26556) Executando Dataset com ID DS_X do tipo Avançado.",
  "15:27:26,001 ERROR [com.foo.Bar] (default task-2) Communications link failure",
  "\tat com.foo.Bar.run(Bar.java:10)",
  "15:27:27,500 WARN  [org.x.Y] (default task-3) aviso qualquer",
].join("\n");

describe("log só com a hora", () => {
  test("reconhece o evento e usa a data assumida", () => {
    const parser = new ChunkedLogParser(1, undefined, "2026-12-16");
    parser.push(TIME_ONLY);
    const events = parser.finish();
    assert.equal(events.length, 3);
    assert.equal(parser.timeOnlyEvents, 3);
    assert.equal(events[1].timestamp, "2026-12-16T15:27:26.001");
    assert.equal(events[1].level, "ERROR");
    assert.equal(events[1].category, "com.foo.Bar");
    assert.equal(events[1].detail, "\tat com.foo.Bar.run(Bar.java:10)");
    assert.equal(events[1].epochMs, Date.UTC(2026, 11, 16, 15, 27, 26, 1));
    assert.ok(isEventBoundary(TIME_ONLY.split("\n")[0]));
    assert.equal(parseLogHead("15:27:26,001 ERROR [c] (t) m", "2026-12-16")?.timestamp, "2026-12-16T15:27:26.001");
  });

  test("linha com data continua usando a própria data", () => {
    const parser = new ChunkedLogParser(1, undefined, "2026-12-16");
    parser.push("2026-07-09 08:12:19,659 INFO  [c] (t) m\n");
    const [e] = parser.finish();
    assert.equal(e.timestamp, "2026-07-09T08:12:19.659");
    assert.equal(parser.timeOnlyEvents, 0);
    // Sem data assumida (chamadas antigas), nada quebra.
    assert.equal(parseLog("08:00:00,000 INFO  [c] (t) m").events.length, 1);
  });

  test("data assumida: nome do arquivo rotacionado ou data de modificação", () => {
    assert.equal(assumedLogDate({ name: "server.log.2026-12-10", lastModified: 0 }), "2026-12-10");
    assert.equal(assumedLogDate({ name: "server-20261216-2058.log", lastModified: 0 }), "2026-12-16");
    const lm = new Date(2026, 11, 16, 20, 19).getTime();
    assert.equal(assumedLogDate({ name: "server.log", lastModified: lm }), "2026-12-16");
  });

  test("análise contínua e em paralelo dão o mesmo resultado e informam a data deduzida", async () => {
    const lines: string[] = [];
    for (let i = 0; i < 3000; i++) {
      const s = 15 * 3600 + i;
      const hh = String(Math.floor(s / 3600)).padStart(2, "0");
      const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
      const ss = String(s % 60).padStart(2, "0");
      lines.push(`${hh}:${mm}:${ss},000 ${i % 7 === 0 ? "ERROR" : "INFO "} [com.x.C${i % 4}] (default task-${i % 3}) mensagem ${i % 10}`);
      if (i % 7 === 0) lines.push("\tat com.x.C.run(C.java:1)");
    }
    const file = new File([lines.join("\n") + "\n"], "server.log.2026-12-16", { lastModified: 0 });
    const a = await analyzeLogFile(file);
    const b = await analyzeLogFileParallel(file, inProcessRunner(3), undefined, undefined, { minBytes: 0, segments: 4 });
    assert.equal(a.assumedDate, "2026-12-16");
    assert.equal(b.assumedDate, "2026-12-16");
    assert.equal(a.summary.totalEvents, 3000);
    assert.deepEqual(b.summary, a.summary);
  });

  test("log com data não ganha aviso de data deduzida", async () => {
    const file = new File(["2026-07-09 08:12:19,659 INFO  [c] (t) m\n"], "server.log", { lastModified: 0 });
    assert.equal((await analyzeLogFile(file)).assumedDate, undefined);
  });
});
