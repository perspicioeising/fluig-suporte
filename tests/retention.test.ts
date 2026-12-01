import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createRetainer, FIRST_PER_PATTERN, LAST_PER_PATTERN } from "../src/modules/support/retention";
import { analyzeEvents, signatureOf } from "../src/modules/support/log-analysis";
import type { LogEvent } from "../src/modules/support/log-parser";

function ev(line: number, message: string, level: LogEvent["level"] = "ERROR", category = "a.B"): LogEvent {
  return { line, timestamp: "2026-01-01 00:00:00,000", epochMs: 1_767_225_600_000 + line * 1000, level, category, thread: "t", message, detail: "stack" };
}

describe("createRetainer", () => {
  it("guarda primeiras e últimas por padrão, em ordem de linha", () => {
    const r = createRetainer();
    for (let i = 1; i <= 100; i++) r.feed(ev(i, `falha ${i}`));
    const kept = r.events();
    assert.equal(kept.length, FIRST_PER_PATTERN + LAST_PER_PATTERN);
    assert.equal(kept[0].line, 1);
    assert.equal(kept[kept.length - 1].line, 100);
    assert.deepEqual(kept.map((e) => e.line), [...kept.map((e) => e.line)].sort((a, b) => a - b));
    assert.equal(r.sampled(), true);
  });

  it("padrão raro no fim do arquivo continua representado", () => {
    const r = createRetainer();
    for (let i = 1; i <= 20_000; i++) r.feed(ev(i, "repetido"));
    r.feed(ev(20_001, "erro raro unico", "ERROR", "x.Y"));
    assert.ok(r.events().some((e) => e.message === "erro raro unico"));
  });

  it("não marca amostragem quando tudo coube", () => {
    const r = createRetainer();
    for (let i = 1; i <= 5; i++) r.feed(ev(i, "pouco"));
    assert.equal(r.sampled(), false);
  });
});

describe("contagem por janela (groupBuckets)", () => {
  it("soma por padrão e janela e bate com o total do grupo", () => {
    const events = Array.from({ length: 50 }, (_, i) => ev(i + 1, "falha de teste"));
    const s = analyzeEvents(events);
    const sig = signatureOf(events[0]);
    const g = s.errorGroups.find((x) => x.signature === sig)!;
    const buckets = s.groupBuckets?.[sig];
    assert.ok(buckets);
    const sum = Object.values(buckets).reduce((a, b) => a + b, 0);
    assert.equal(sum, g.count);
  });
});
