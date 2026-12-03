import { test } from "node:test";
import assert from "node:assert/strict";
import { generateWidgetToken, hashWidgetToken, readBearerToken } from "../src/modules/widget-api/token";
import { toWidgetMonitoring } from "../src/modules/widget-api/monitoring-view";
import type { MonitoringSnapshot } from "../src/modules/monitoring/analysis";
import type { TrendPoint } from "../src/modules/monitoring/trend";

test("widget-api: token tem formato fixo, hash estável e prefixo que não revela o token", () => {
  const a = generateWidgetToken();
  const b = generateWidgetToken();
  assert.match(a.token, /^hbw_[A-Za-z0-9_-]{43}$/);
  assert.notEqual(a.token, b.token);
  assert.equal(a.hash, hashWidgetToken(a.token));
  assert.equal(a.hash.length, 64);
  assert.equal(a.prefix, a.token.slice(0, 12));
  assert.ok(!a.hash.includes(a.token));
});

test("widget-api: só aceita 'Bearer hbw_...' válido", () => {
  const { token } = generateWidgetToken();
  assert.equal(readBearerToken(`Bearer ${token}`), token);
  assert.equal(readBearerToken(`bearer   ${token}`), token);
  assert.equal(readBearerToken(token), null);
  assert.equal(readBearerToken(`Bearer ${token}x`), null);
  assert.equal(readBearerToken("Bearer abc"), null);
  assert.equal(readBearerToken(null), null);
  assert.equal(readBearerToken(`Basic ${token}`), null);
});

const NOW = Date.UTC(2026, 11, 3, 12, 0, 0);
const snapshot = {
  collectedAt: NOW,
  status: "atencao",
  alerts: [{ id: "disk", severity: "media", title: "Disco em 85%", detail: "Libere espaço." }],
  gauges: [{ id: "disk", label: "Disco", used: 85, max: 100, pct: 85.04, peak: null }],
  jvm: { heapUsed: null, nonHeapUsed: null },
  clusterNode: "node1",
  connectedUsers: 120,
  runtime: { startedAt: null, uptimeMs: 3_600_000, systemUptimeSec: null },
  threads: { count: 300, peak: 420, daemon: null, totalStarted: null },
  database: { name: null, version: null, driver: null, driverVersion: null, sizeError: null },
  os: { cores: null, arch: null, memTotal: null, memFree: null, diskTotal: null, diskFree: null, logSize: null, tempSize: null, heapMax: null },
  pools: [],
  poolStatsOff: false,
  artifacts: { apps: [], core: [], system: [] },
  licenses: [{ tenantId: 1, activeUsers: 50, total: 100, remaining: 50 }],
  licenseError: null,
  health: { ok: true, status: 200, durationMs: 412.6 },
  services: [{ key: "SOLR", label: "Solr", status: "ok", successRate: 100, impact: "alta" }],
  servicesError: null,
} as unknown as MonitoringSnapshot;

const point = (at: number): TrendPoint =>
  ({ at, status: "ok", heapUsed: 50, heapMax: 100, memoryUsed: null, memoryTotal: null, diskUsed: 80, diskTotal: 100, logSize: null, users: 10, threads: null, alerts: 0, servicesFailing: 0, heapPeak: null, metaspaceUsed: null, metaspaceMax: null, threadsPeak: null, healthMs: null }) as TrendPoint;

test("widget-api: resumo do Monitoramento traz só o necessário e as últimas 24 h", () => {
  const points = [point(NOW - 2 * 86_400_000), ...Array.from({ length: 300 }, (_, i) => point(NOW - i * 60_000))].sort((a, b) => a.at - b.at);
  const view = toWidgetMonitoring({ environment: "QA", snapshot, points, projection: { kind: "enche", days: 46.7, growthPerDay: 1000 } });
  assert.equal(view.environment, "QA");
  assert.equal(view.health?.ms, 413);
  assert.equal(view.gauges[0].pct, 85);
  assert.deepEqual(view.alerts, [{ severity: "media", title: "Disco em 85%", detail: "Libere espaço." }]);
  assert.equal(view.disk.days, 47);
  assert.ok(view.trend.length <= 97);
  assert.ok(view.trend.every((p) => p.at >= NOW - 86_400_000));
  assert.equal(view.trend[0].heapPct, 50);
  assert.equal(view.trend[0].diskPct, 80);
  assert.ok(!("artifacts" in view) && !("pools" in view));
});

test("widget-api: sem projeção e sem histórico", () => {
  const view = toWidgetMonitoring({ environment: "QA", snapshot, points: [], projection: null });
  assert.deepEqual(view.disk, { days: null, growthPerDay: null, note: null });
  assert.deepEqual(view.trend, []);
});
