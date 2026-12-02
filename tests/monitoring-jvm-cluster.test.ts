import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeReport, clusterNodeFromCookie } from "../src/modules/monitoring/analysis";
import { clusterNodes, filterByNode, pointsInRange, TIMELINE_METRICS, timelineCsv, timelineJson } from "../src/modules/monitoring/timeline";
import { pointFromSnapshot, type TrendPoint } from "../src/modules/monitoring/trend";

const GB = 1024 ** 3;
const H = 3_600_000;
const T0 = Date.UTC(2026, 11, 1, 0, 0);

function point(i: number, over: Partial<TrendPoint> = {}): TrendPoint {
  return {
    at: T0 + i * H,
    status: "ok",
    heapUsed: null,
    heapMax: null,
    memoryUsed: null,
    memoryTotal: null,
    diskUsed: null,
    diskTotal: null,
    logSize: null,
    users: null,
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

test("nó do cluster: sufixo do JSESSIONID (jvmRoute)", () => {
  assert.equal(clusterNodeFromCookie("JSESSIONID=AbC123.node2; other=1"), "node2");
  assert.equal(clusterNodeFromCookie("x=1; JSESSIONID=abc.fluig-01"), "fluig-01");
  // Instância única: sem sufixo.
  assert.equal(clusterNodeFromCookie("JSESSIONID=abc123"), null);
  assert.equal(clusterNodeFromCookie(""), null);
  assert.equal(clusterNodeFromCookie(null), null);
  // Valor estranho não vai para a tela nem para o banco.
  assert.equal(clusterNodeFromCookie("JSESSIONID=abc.<script>"), null);
});

test("relatório: heap e non-heap da JVM e nó da coleta", () => {
  const s = analyzeReport(
    {
      MEMORY: { "heap-memory-usage": 3 * GB, "non-heap-memory-usage": 0.5 * GB },
      OPERATION_SYSTEM: { "heap-max-size": 8 * GB },
    },
    T0,
    { clusterNode: "node1" },
  );
  assert.equal(s.jvm.heapUsed, 3 * GB);
  assert.equal(s.jvm.nonHeapUsed, 0.5 * GB);
  assert.equal(s.clusterNode, "node1");
  const p = pointFromSnapshot(s);
  assert.equal(p.jvmHeapUsed, 3 * GB);
  assert.equal(p.nonHeapUsed, 0.5 * GB);
  assert.equal(p.jvmHeapMax, 8 * GB);
  assert.equal(p.clusterNode, "node1");

  const empty = analyzeReport({}, T0);
  assert.equal(empty.jvm.heapUsed, null);
  assert.equal(empty.clusterNode, null);
});

test("linha do tempo: memória da JVM soma heap e non-heap, com limite de 90% do -Xmx", () => {
  const jvm = TIMELINE_METRICS.find((m) => m.id === "jvm")!;
  const p = point(0, { jvmHeapUsed: 3 * GB, nonHeapUsed: 1 * GB, jvmHeapMax: 10 * GB });
  const [total, nonHeap, limit] = jvm.series;
  assert.equal(total.get(p), 4 * GB);
  assert.equal(nonHeap.get(p), 1 * GB);
  assert.equal(limit.get(p), 9 * GB);
  assert.ok(limit.limit);
  // Coleta antiga (sem a migration 0018): sem dados, não zero.
  assert.equal(total.get(point(0)), null);
  assert.equal(limit.get(point(0)), null);
});

test("linha do tempo: filtro por nó e períodos curtos", () => {
  const pts = [point(0, { clusterNode: "node2" }), point(1, { clusterNode: "node1" }), point(2), point(8, { clusterNode: "node2" })];
  assert.deepEqual(clusterNodes(pts), ["node1", "node2"]);
  assert.equal(filterByNode(pts, "node2").length, 2);
  assert.equal(filterByNode(pts, null).length, 4);
  assert.equal(pointsInRange(pts, "6h").length, 2); // 2 h e 8 h (a janela inclui a ponta)
  assert.equal(pointsInRange(pts, "12h").length, 4);
});

test("exportação: CSV com ; e BOM, JSON com as mesmas colunas", () => {
  const pts = [point(0, { clusterNode: "node1", users: 12, nonHeapUsed: 100 }), point(1, { status: "atencao" })];
  const csv = timelineCsv(pts);
  assert.ok(csv.startsWith("\uFEFFcoletado_em;situacao;no_cluster;"));
  const lines = csv.trim().split("\r\n");
  assert.equal(lines.length, 3);
  assert.ok(lines[1].startsWith(`${new Date(T0).toISOString()};ok;node1;`));
  const json = JSON.parse(timelineJson(pts, { environment: "QA", node: null, range: "24h" }));
  assert.equal(json.ambiente, "QA");
  assert.equal(json.no_cluster, "todos");
  assert.equal(json.coletas.length, 2);
  assert.equal(json.coletas[0].usuarios_conectados, 12);
  assert.equal(json.coletas[0].non_heap_usado_bytes, 100);
  assert.equal(json.coletas[1].no_cluster, null);
});
