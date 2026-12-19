import { test } from "node:test";
import assert from "node:assert/strict";
import { formatMetric, pointsInRange, seriesStats, seriesValues, splitOnGaps, TIMELINE_METRICS, yDomain } from "../src/modules/monitoring/timeline";
import type { TrendPoint } from "../src/modules/monitoring/trend";

const H = 3_600_000;
const T0 = Date.UTC(2026, 10, 1, 0, 0);

function point(i: number, over: Partial<TrendPoint> = {}): TrendPoint {
  return {
    at: T0 + i * H,
    status: "ok",
    heapUsed: 50,
    heapMax: 100,
    memoryUsed: null,
    memoryTotal: null,
    diskUsed: null,
    diskTotal: null,
    logSize: null,
    users: 10 + i,
    threads: null,
    alerts: 0,
    servicesFailing: null,
    heapPeak: null,
    metaspaceUsed: null,
    metaspaceMax: null,
    threadsPeak: null,
    healthMs: null,
    ...over,
  };
}

test("linha do tempo: período conta a partir da coleta mais recente", () => {
  const pts = Array.from({ length: 30 }, (_, i) => point(i));
  const last24 = pointsInRange(pts, "24h");
  assert.equal(last24.length, 25); // 24 h incluindo as duas pontas
  assert.equal(last24[0].at, pts[5].at);
  assert.equal(pointsInRange(pts, "7d").length, 30);
  assert.deepEqual(pointsInRange([], "24h"), []);
});

test("linha do tempo: pico guarda valor e horário; média e mínimo", () => {
  const pts = [point(0, { heapUsed: 40 }), point(1, { heapUsed: 95 }), point(2, { heapUsed: 60 })];
  const heap = TIMELINE_METRICS.find((m) => m.id === "heap")!;
  const values = seriesValues(pts, heap.series[0].get);
  const stats = seriesStats(values)!;
  assert.equal(stats.peak.value, 95);
  assert.equal(stats.peak.at, pts[1].at);
  assert.equal(stats.min.value, 40);
  assert.equal(stats.last.value, 60);
  assert.equal(Math.round(stats.avg), 65);
  assert.equal(seriesStats([]), null);
});

test("linha do tempo: valores nulos (coletas antigas, sem a migration) são ignorados", () => {
  const pts = [point(0), point(1, { heapPeak: 80 }), point(2)];
  const heap = TIMELINE_METRICS.find((m) => m.id === "heap")!;
  const peak = seriesValues(pts, heap.series[1].get);
  assert.equal(peak.length, 1);
  assert.equal(peak[0].value, 80);
});

test("linha do tempo: lacuna de coleta quebra a linha", () => {
  const v = [0, 1, 2, 10, 11].map((i) => ({ at: T0 + i * H, value: i }));
  const segs = splitOnGaps(v);
  assert.equal(segs.length, 2);
  assert.deepEqual(segs.map((s) => s.length), [3, 2]);
  assert.equal(splitOnGaps([]).length, 0);
  assert.equal(splitOnGaps([v[0]]).length, 1);
});

test("linha do tempo: eixo Y de percentual vai de 0 a 100 e aproxima variações pequenas", () => {
  assert.deepEqual(yDomain([10, 20], "pct"), [0, 100]);
  const [lo, hi] = yDomain([50_000, 50_200], "bytes");
  assert.ok(lo > 40_000 && hi > 50_200);
  const [lo2] = yDomain([10, 500], "count");
  assert.equal(lo2, 0);
  // Contagem constante e latência estável não são ampliadas.
  const [lo3, hi3] = yDomain([8, 8, 8], "count");
  assert.equal(lo3, 0);
  assert.ok(hi3 > 8);
  assert.equal(yDomain([129, 133], "ms")[0], 0);
});

test("linha do tempo: formatação por unidade", () => {
  assert.equal(formatMetric(92.345, "pct"), "92,3%");
  assert.equal(formatMetric(850, "ms"), "850 ms");
  assert.equal(formatMetric(2300, "ms"), "2,3 s");
  assert.equal(formatMetric(8315, "count"), "8.315");
});

test("linha do tempo: memória, disco, heap e metaspace mostram os valores absolutos como em Recursos", () => {
  const GB = 1024 ** 3;
  const p = point(0, { memoryUsed: 12 * GB, memoryTotal: 16 * GB, diskUsed: 300 * GB, diskTotal: 500 * GB, heapUsed: 2 * GB, heapMax: 8 * GB, metaspaceUsed: null, metaspaceMax: null, jvmHeapMax: 8 * GB });
  const detail = (id: string) => TIMELINE_METRICS.find((m) => m.id === id)?.detail?.(p) ?? null;
  assert.equal(detail("memory"), "12,0 GB de 16,0 GB · livre 4,00 GB");
  assert.equal(detail("disk"), "300 GB de 500 GB · livre 200 GB");
  assert.equal(detail("heap"), "2,00 GB de 8,00 GB");
  assert.equal(detail("jvm"), "-Xmx 8,00 GB");
  // Sem o dado na coleta, não inventa valor.
  assert.equal(detail("metaspace"), null);
  assert.equal(detail("users"), null);
});
