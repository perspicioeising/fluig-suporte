import { test } from "node:test";
import assert from "node:assert/strict";
import { heapPeakCrossing } from "../src/modules/monitoring/alert-rules";
import { isCollectionDue, normalizeInterval } from "../src/modules/monitoring/schedule";
import { weeklyFacts, weeklySection } from "../src/modules/monitoring/weekly-report";
import type { TrendPoint } from "../src/modules/monitoring/trend";

const H = 3_600_000;
const T0 = Date.UTC(2026, 10, 30, 12, 0);
const GB = 1024 ** 3;

function p(i: number, over: Partial<TrendPoint> = {}): TrendPoint {
  return {
    at: T0 + i * H,
    status: "ok",
    heapUsed: 2 * GB,
    heapMax: 4 * GB,
    memoryUsed: 8 * GB,
    memoryTotal: 16 * GB,
    diskUsed: 70 * GB,
    diskTotal: 100 * GB,
    logSize: null,
    users: 100,
    threads: 500,
    alerts: 0,
    servicesFailing: null,
    heapPeak: 2.5 * GB,
    metaspaceUsed: null,
    metaspaceMax: null,
    threadsPeak: 600,
    healthMs: 120,
    ...over,
  };
}

test("pico da JVM: avisa quando o pico novo passa de 90% entre coletas", () => {
  const prev = p(0);
  const cur = p(1, { heapPeak: 3.8 * GB });
  const a = heapPeakCrossing(prev, cur);
  assert.ok(a);
  assert.equal(a.key, "heap-peak");
  assert.equal(a.severity, "alta");
  assert.match(a.title, /95/);
});

test("pico da JVM: não repete quando o pico não mudou, nem abaixo de 90%", () => {
  assert.equal(heapPeakCrossing(p(0, { heapPeak: 3.8 * GB }), p(1, { heapPeak: 3.8 * GB })), null);
  assert.equal(heapPeakCrossing(p(0), p(1, { heapPeak: 3 * GB })), null);
  assert.equal(heapPeakCrossing(p(0), p(1, { heapPeak: null })), null);
});

test("pico da JVM: reinício (pico menor que antes) que já passou de 90% também avisa", () => {
  assert.ok(heapPeakCrossing(p(0, { heapPeak: 3.9 * GB }), p(1, { heapPeak: 3.7 * GB })));
});

test("agenda: intervalo por ambiente com folga para a variação do cron", () => {
  const now = T0;
  assert.equal(isCollectionDue(null, now, 60), true);
  assert.equal(isCollectionDue(now - 59 * 60_000, now, 60), true); // cron 1 min adiantado
  assert.equal(isCollectionDue(now - 45 * 60_000, now, 60), false);
  assert.equal(isCollectionDue(now - 15 * 60_000 + 20_000, now, 15), true);
  assert.equal(isCollectionDue(now - 5 * 60_000, now, 15), false);
  assert.equal(normalizeInterval(30), 30);
  assert.equal(normalizeInterval(7), 60);
  assert.equal(normalizeInterval(null), 60);
});

test("resumo semanal: picos, disco, reinícios e lacunas", () => {
  const pts = [
    p(0),
    p(1, { heapUsed: 3.2 * GB, users: 900 }),
    p(2, { heapPeak: 1 * GB, diskUsed: 72 * GB }), // pico caiu: JVM reiniciou
    p(6, { diskUsed: 73 * GB, healthMs: 900, status: "atencao" }), // 4 h sem coleta
  ];
  const f = weeklyFacts(pts);
  assert.equal(f.collections, 4);
  assert.equal(f.restarts, 1);
  assert.equal(Math.round(f.heapPeak!.value), 80);
  assert.equal(f.usersPeak!.value, 900);
  assert.equal(f.healthWorst!.value, 900);
  assert.ok(f.longestGap && f.longestGap.to - f.longestGap.from === 4 * H);
  assert.equal(f.worstStatus, "atencao");
  const text = weeklySection("QA", pts, 3);
  assert.match(text, /\*QA\* 🟠/);
  assert.match(text, /Reinícios do Fluig percebidos: 1/);
  assert.match(text, /Sem coleta por ~4 h/);
  assert.match(text, /3 aviso\(s\)/);
});

test("resumo semanal: ambiente sem coletas", () => {
  assert.match(weeklySection("Prod", [], 0), /Nenhuma coleta guardada/);
});
