import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_INTERVAL, INTERVAL_LABEL, MONITORING_INTERVALS, isCollectionDue, minScheduledGapMs, normalizeInterval, toleranceMs } from "../src/modules/monitoring/schedule";
import { thinPoints, type TrendPoint } from "../src/modules/monitoring/trend";

test("intervalos: 3 e 5 minutos entram; 15 continua o padrão", () => {
  assert.deepEqual([...MONITORING_INTERVALS], [3, 5, 15, 30, 60]);
  assert.equal(DEFAULT_INTERVAL, 15);
  assert.equal(normalizeInterval(3), 3);
  assert.equal(normalizeInterval("5"), 5);
  assert.equal(normalizeInterval(4), 15);
  assert.equal(INTERVAL_LABEL[3], "3 minutos");
});

test("folga proporcional: 3 min não coleta a cada minuto nem pula ciclo", () => {
  const now = 1_800_000_000_000;
  assert.equal(toleranceMs(3), 45_000);
  assert.equal(toleranceMs(15), 225_000);
  assert.equal(toleranceMs(60), 240_000);
  // Cron a cada minuto; coleta gravada há 1 ou 2 min: ainda não.
  assert.equal(isCollectionDue(now - 60_000, now, 3), false);
  assert.equal(isCollectionDue(now - 120_000, now, 3), false);
  // 2 min 20 s (coleta anterior terminou ~40 s depois do início): já é hora.
  assert.equal(isCollectionDue(now - 140_000, now, 3), true);
  assert.equal(isCollectionDue(now - 4 * 60_000, now, 5), true);
  assert.equal(isCollectionDue(now - 3 * 60_000, now, 5), false);
  // A gravação da agendada segue o mesmo critério (antes era fixa em 10 min e descartava 3 e 5).
  assert.equal(minScheduledGapMs(3), 135_000);
  assert.ok(minScheduledGapMs(5) < 5 * 60_000);
});

const pt = (i: number, over: Partial<TrendPoint> = {}): TrendPoint => ({
  at: 1_800_000_000_000 + i * 180_000,
  status: "ok",
  heapUsed: 50 + (i % 10),
  heapMax: 100,
  memoryUsed: 40,
  memoryTotal: 100,
  diskUsed: 60,
  diskTotal: 100,
  logSize: 10,
  users: 5,
  threads: 100,
  alerts: 0,
  servicesFailing: 0,
  heapPeak: 60,
  metaspaceUsed: 20,
  metaspaceMax: 50,
  threadsPeak: 120,
  healthMs: 100,
  startedAt: 1,
  clusterNode: null,
  ...over,
});

test("thinPoints: rarefaz 30 dias a cada 3 min sem perder pico, mínimo nem reinício", () => {
  const points = Array.from({ length: 14_400 }, (_, i) => pt(i));
  points[7_777] = pt(7_777, { heapUsed: 99.9 }); // pico isolado
  points[3_333] = pt(3_333, { healthMs: 5 }); // mínimo isolado
  for (let i = 10_000; i < points.length; i++) points[i] = { ...points[i], startedAt: 2 }; // reinício
  const thin = thinPoints(points);
  assert.ok(thin.length <= 2000 && thin.length > 1500, String(thin.length));
  assert.ok(thin.some((p) => p.heapUsed === 99.9), "pico mantido");
  assert.ok(thin.some((p) => p.healthMs === 5), "mínimo mantido");
  assert.ok(thin.some((p) => p.at === points[10_000].at), "primeiro ponto depois do reinício mantido");
  assert.equal(thin[0], points[0]);
  assert.equal(thin.at(-1), points.at(-1));
  for (let i = 1; i < thin.length; i++) assert.ok(thin[i].at > thin[i - 1].at, "ordem cronológica");
  // Média do heap continua próxima (amostra espaçada por igual).
  const avg = (xs: TrendPoint[]) => xs.reduce((s, p) => s + (p.heapUsed ?? 0), 0) / xs.length;
  assert.ok(Math.abs(avg(thin) - avg(points)) < 0.5, `${avg(thin)} × ${avg(points)}`);
  // Poucos pontos: nada muda.
  const few = points.slice(0, 100);
  assert.equal(thinPoints(few), few);
});
