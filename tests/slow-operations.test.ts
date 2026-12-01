import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createIssueAccumulator } from "../src/modules/support/known-issues";
import type { LogEvent } from "../src/modules/support/log-parser";

function ev(line: number, message: string, epochMs = 1_000_000 + line * 1000): LogEvent {
  return { line, timestamp: "", epochMs, level: "WARN", category: "com.fluig.monitoring.jschronos.JSChronos", thread: "t", message, detail: "" };
}

describe("operações lentas (JSChronos)", () => {
  it("agrega por nome com máximo, total e período", () => {
    const acc = createIssueAccumulator();
    acc.feed(ev(1, "DatasetFactory.getDataset.ds_X executou por 40 segundos"));
    acc.feed(ev(2, "DatasetFactory.getDataset.ds_X executou por 100 segundos"));
    const [op] = acc.slowOperations();
    assert.equal(op.name, "DatasetFactory.getDataset.ds_X");
    assert.equal(op.maxSeconds, 100);
    assert.equal(op.count, 2);
    assert.equal(op.totalSeconds, 140);
    assert.ok((op.lastEpochMs ?? 0) > (op.firstEpochMs ?? 0));
  });

  it("entende minutos e horas e ignora o que está abaixo de 30 s", () => {
    const acc = createIssueAccumulator();
    acc.feed(ev(1, "Proc-A.step executou por 2 minutos"));
    acc.feed(ev(2, "Rapida executou por 5 segundos"));
    acc.feed(ev(3, "Longa executou por 1 hora"));
    const ops = acc.slowOperations();
    assert.deepEqual(ops.map((o) => [o.name, o.maxSeconds]), [["Longa", 3600], ["Proc-A.step", 120]]);
  });
});
