import { test } from "node:test";
import assert from "node:assert/strict";
import { detectRestarts, niceScale, nodeLabels, nodeSegments, otherNodeBands, seriesValues } from "../src/modules/monitoring/timeline";
import type { TrendPoint } from "../src/modules/monitoring/trend";

const M = 60_000;
const T0 = Date.UTC(2026, 11, 18, 0, 0);
function pt(min: number, node: string | null, over: Partial<TrendPoint> = {}): TrendPoint {
  return {
    at: T0 + min * M,
    status: "ok",
    heapUsed: 50,
    heapMax: 100,
    memoryUsed: null,
    memoryTotal: null,
    diskUsed: null,
    diskTotal: null,
    logSize: null,
    users: 1,
    threads: 100,
    alerts: 0,
    servicesFailing: null,
    heapPeak: 80,
    metaspaceUsed: null,
    metaspaceMax: null,
    threadsPeak: 500,
    healthMs: null,
    clusterNode: node,
    ...over,
  };
}

test("nome curto do nó: tira o começo e o fim em comum", () => {
  const nodes = ["180380-fluig-elastic-n-fl-p-co6b05-2-5170blin-sp03", "180380-fluig-elastic-n-fl-p-co6b05-3-34679lin-sp03"];
  assert.deepEqual(nodeLabels(nodes), { [nodes[0]]: "2-5170blin", [nodes[1]]: "3-34679lin" });
  assert.deepEqual(nodeLabels(["node1", "node2"]), { node1: "node1", node2: "node2" });
});

test("série de um nó: ponte quando outro nó atendeu, quebra quando o ambiente ficou sem coleta", () => {
  // A de 0 a 60 min, B de 75 a 300 min, A de novo de 315 a 345; depois 5 h sem coleta e A volta.
  const env: TrendPoint[] = [];
  for (let m = 0; m <= 60; m += 15) env.push(pt(m, "A"));
  for (let m = 75; m <= 300; m += 15) env.push(pt(m, "B"));
  for (let m = 315; m <= 345; m += 15) env.push(pt(m, "A"));
  env.push(pt(645, "A"));
  const mine = env.filter((p) => p.clusterNode === "A");
  const values = seriesValues(mine, (p) => p.heapUsed);
  const { segments, bridges } = nodeSegments(values, env.map((p) => p.at), new Set(mine.map((p) => p.at)));
  assert.equal(segments.length, 3);
  assert.equal(bridges.length, 1);
  assert.equal(bridges[0][0].at, T0 + 60 * M);
  assert.equal(bridges[0][1].at, T0 + 315 * M);

  const bands = otherNodeBands(env, "A", T0, T0 + 645 * M);
  assert.deepEqual(bands[0], { from: T0 + 60 * M, to: T0 + 315 * M });
  // A lacuna sem coleta nenhuma (345 → 645) não é "outro nó".
  assert.equal(bands.length, 1);
});

test("alternância rápida do balanceador não vira ponte nem faixa", () => {
  const env = [pt(0, "A"), pt(15, "B"), pt(30, "A"), pt(45, "B"), pt(60, "A")];
  const mine = env.filter((p) => p.clusterNode === "A");
  const r = nodeSegments(seriesValues(mine, (p) => p.heapUsed), env.map((p) => p.at), new Set(mine.map((p) => p.at)));
  assert.equal(r.segments.length, 1);
  assert.equal(r.bridges.length, 0);
  assert.equal(otherNodeBands(env, "A", T0, T0 + 60 * M).length, 0);
});

test("reinício exato pelo início da JVM; provável pelos picos zerados; sem falso positivo", () => {
  const s1 = T0 - 3600_000;
  const s2 = T0 + 50 * M;
  const exact = detectRestarts([pt(0, "A", { startedAt: s1 }), pt(30, "A", { startedAt: s1 }), pt(60, "A", { startedAt: s2 })], T0);
  assert.deepEqual(exact, [{ at: s2, node: "A", exact: true }]);

  const probable = detectRestarts([pt(0, "B"), pt(30, "B", { threadsPeak: 520 }), pt(60, "B", { threadsPeak: 300, heapPeak: 20 })], T0);
  assert.deepEqual(probable, [{ at: T0 + 60 * M, after: T0 + 30 * M, node: "B", exact: false }]);

  // Picos iguais ou crescendo, e nós diferentes intercalados: nenhum reinício.
  assert.deepEqual(detectRestarts([pt(0, "A"), pt(15, "B", { threadsPeak: 100 }), pt(30, "A", { threadsPeak: 600 })], T0), []);
  // Início da JVM dentro do período, antes da primeira coleta do nó.
  assert.deepEqual(detectRestarts([pt(30, "C", { startedAt: T0 + 10 * M })], T0), [{ at: T0 + 10 * M, node: "C", exact: true }]);
});

test("escala com números redondos", () => {
  assert.deepEqual(niceScale(0, 75_484, "count").ticks, [0, 20_000, 40_000, 60_000, 80_000]);
  assert.deepEqual(niceScale(0, 100, "pct").ticks, [0, 25, 50, 75, 100]);
  const GB = 1024 ** 3;
  assert.deepEqual(niceScale(0, 11.9 * GB, "bytes").ticks, [0, 4 * GB, 8 * GB, 12 * GB]);
  const ms = niceScale(0, 10_200, "ms");
  assert.equal(ms.lo, 0);
  assert.ok(ms.hi >= 10_200 && ms.ticks.length <= 6);
});

test("idade da leitura de um nó", async () => {
  const { ageLabel, STALE_MS } = await import("../src/modules/monitoring/timeline");
  assert.equal(ageLabel(20 * M), "há 20 min");
  assert.equal(ageLabel(21 * 3600_000), "há 21 h");
  assert.equal(ageLabel(3 * 86400_000), "há 3 dias");
  assert.equal(STALE_MS, 2 * 3600_000);
});
