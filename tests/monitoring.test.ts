import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { analyzeReport, buildMonitoringSummary } from "@/modules/monitoring/analysis";
import { formatBytes, formatUptime } from "@/modules/monitoring/format";

// Relatório real do 200qa (listas de artefatos reduzidas).
const REPORT = {
  DATA_SOURCE_FLUIGDS: { "max-pool-size": 35, "min-pool-size": 5, "active-count": 0, "created-count": 0, "max-used-count": 0, "available-count": 0 },
  DATA_SOURCE_FLUIGDSRO: { "max-pool-size": 35, "min-pool-size": 5, "active-count": 0, "created-count": 0, "max-used-count": 0, "available-count": 0 },
  DATABASE_INFO: {
    databaseName: "Oracle",
    databaseVersion: "Oracle Database 19c Standard Edition 2 Release 19.0.0.0.0 - Production",
    driverName: "Oracle JDBC driver",
    driverVersion: "12.2.0.1.0",
  },
  CONNECTED_USERS: { connectedUsers: 4125 },
  MEMORY: { "heap-memory-usage": 2124612488, "non-heap-memory-usage": 624377904 },
  DATABASE_TRAFFIC: { message: "Return of data base traffic is not allowed" },
  DATABASE_SIZE: { error: "ORA-00942: table or view does not exist\n" },
  ARTIFACTS_APPS_DIR: [
    { name: "oi.war", md5: "1222b9cec785d42d1650865b0a89e6ae" },
    { name: "helloWorld.war", md5: "4ac3575a0cd2ed12651b1fb25cf716a2" },
  ],
  ARTIFACTS_CORE_DIR: [{ name: "fluig-server.ear", md5: "cee2d3ef2730c4a464fe536099ebd97e" }],
  ARTIFACTS_SYSTEM_DIR: [{ name: "ftp.war", md5: "e371cb2c3e74fa8e7655f9e319c7f1d0" }],
  LOG_DIR_SIZE_MONITOR: { message: "Metric deprecated." },
  RUNTIME: { startTime: 1796041110999, uptime: 22289067 },
  THREADING: { count: 505, peakCount: 610, deamonCount: 305, totalStartedCount: 15106 },
  DETAILED_MEMORY: {
    Metaspace: { type: "NON_HEAP", usage: { init: 0, used: 411888696, committed: 457216000, max: 1073741824 } },
    "G1 Eden Space": { type: "HEAP", usage: { init: 113246208, used: 193986560, committed: 392167424, max: -1 } },
    "G1 Old Gen": { type: "HEAP", usage: { init: 2034237440, used: 1896022920, committed: 2153775104, max: 4294967296 } },
  },
  OPERATION_SYSTEM: {
    "server-memory-size": 16720576512,
    "server-memory-free": 11314868224,
    "server-hd-space": "103374475264",
    "server-hd-space-free": "23746695168",
    "server-core-system": 8,
    "server-arch-system": "amd64",
    "server-temp-size": 971197289,
    "server-log-size": 53540372332,
    "heap-max-size": 4294967296,
    "system-uptime": 919949,
  },
};

const NOW = Date.UTC(2026, 10, 4, 12, 0, 0);

describe("monitoramento: análise do relatório", () => {
  const snap = analyzeReport(REPORT, NOW);

  test("extrai indicadores básicos", () => {
    assert.equal(snap.connectedUsers, 4125);
    assert.equal(snap.threads.count, 505);
    assert.equal(snap.threads.peak, 610);
    assert.equal(snap.database.name, "Oracle");
    assert.equal(snap.runtime.uptimeMs, 22289067);
    assert.equal(snap.os.diskFree, 23746695168); // veio como string no JSON
    assert.equal(snap.pools.length, 2);
    assert.equal(snap.artifacts.apps.length, 2);
  });

  test("calcula os medidores de memória e disco", () => {
    const pct = (id: string) => snap.gauges.find((g) => g.id === id)?.pct;
    assert.ok(Math.abs((pct("old-gen") ?? 0) - 44.1) < 0.2);
    assert.ok(Math.abs((pct("heap") ?? 0) - 49.5) < 0.2);
    assert.ok(Math.abs((pct("metaspace") ?? 0) - 38.4) < 0.2);
    assert.ok(Math.abs((pct("disk") ?? 0) - 77) < 0.5);
  });

  test("aponta logs grandes, pool sem estatística e tamanho do banco indisponível", () => {
    const ids = snap.alerts.map((a) => a.id);
    assert.ok(ids.includes("log-dir-large"));
    assert.ok(ids.includes("pool-stats-off"));
    assert.ok(ids.includes("db-size-error"));
    // disco com 23% livre e memória em níveis normais: sem alerta
    assert.ok(!ids.includes("disk-low"));
    assert.ok(!ids.includes("mem-old-gen"));
  });

  test("status geral: atenção (há alerta médio, nenhum alto)", () => {
    assert.equal(snap.status, "atencao");
    assert.ok(!snap.alerts.some((a) => a.severity === "alta"));
  });

  test("resumo em Markdown traz o ambiente, a situação e os alertas", () => {
    const text = buildMonitoringSummary(snap, "200qa");
    assert.match(text, /Monitoramento — 200qa/);
    assert.match(text, /Atenção/);
    assert.match(text, /Diretório de logs/);
  });
});

describe("monitoramento: limiares", () => {
  test("Old Gen acima de 90% é alerta alto", () => {
    const snap = analyzeReport(
      {
        DETAILED_MEMORY: { "G1 Old Gen": { usage: { used: 95, max: 100 } } },
      },
      NOW,
    );
    const a = snap.alerts.find((x) => x.id === "mem-old-gen");
    assert.equal(a?.severity, "alta");
    assert.equal(snap.status, "critico");
  });

  test("pool com conexões ativas perto do limite gera alerta", () => {
    const snap = analyzeReport(
      {
        CONNECTED_USERS: { connectedUsers: 10 },
        DATA_SOURCE_FLUIGDS: { "max-pool-size": 10, "active-count": 9, "created-count": 9, "max-used-count": 9 },
      },
      NOW,
    );
    assert.equal(snap.alerts.find((a) => a.id === "pool-FLUIGDS")?.severity, "alta");
    assert.equal(snap.poolStatsOff, false);
  });

  test("pouco espaço em disco", () => {
    const snap = analyzeReport(
      { OPERATION_SYSTEM: { "server-hd-space": 1000, "server-hd-space-free": 50 } },
      NOW,
    );
    assert.equal(snap.alerts.find((a) => a.id === "disk-low")?.severity, "alta");
  });
});

describe("monitoramento: licenças e healthCheck", () => {
  // Resposta real de /license/api/v1/licenses no 200qa.
  const LICENSE = { items: [{ tenantId: 1, activeUsers: 109, totalLicenses: 0, remainingLicenses: -109 }], hasNext: false };

  test("usuários ativos sem licença geram alerta médio", () => {
    const snap = analyzeReport({}, NOW, { license: LICENSE });
    assert.equal(snap.licenses.length, 1);
    assert.equal(snap.licenses[0].activeUsers, 109);
    const a = snap.alerts.find((x) => x.id === "license-over-1");
    assert.equal(a?.severity, "media");
    assert.match(a?.detail ?? "", /nenhuma licença cadastrada/);
  });

  test("excedente de licenças informa o tamanho do excesso", () => {
    const snap = analyzeReport({}, NOW, {
      license: { items: [{ tenantId: 1, activeUsers: 120, totalLicenses: 100, remainingLicenses: -20 }] },
    });
    assert.match(snap.alerts.find((x) => x.id === "license-over-1")?.detail ?? "", /excedente de 20/);
  });

  test("poucas licenças restantes é alerta baixo; folga normal não alerta", () => {
    const low = analyzeReport({}, NOW, { license: { items: [{ tenantId: 1, activeUsers: 95, totalLicenses: 100, remainingLicenses: 5 }] } });
    assert.equal(low.alerts.find((x) => x.id === "license-low-1")?.severity, "baixa");
    const ok = analyzeReport({}, NOW, { license: { items: [{ tenantId: 1, activeUsers: 10, totalLicenses: 100, remainingLicenses: 90 }] } });
    assert.equal(ok.alerts.length, 0);
  });

  test("licença indisponível guarda o motivo e não gera alerta", () => {
    const snap = analyzeReport({}, NOW, { licenseError: "sem permissão" });
    assert.equal(snap.licenseError, "sem permissão");
    assert.deepEqual(snap.licenses, []);
  });

  test("healthCheck fora do ar é alerta alto e deixa o status crítico", () => {
    const snap = analyzeReport({}, NOW, { health: { ok: false, status: 503, durationMs: 40 } });
    assert.equal(snap.alerts.find((x) => x.id === "health-down")?.severity, "alta");
    assert.equal(snap.status, "critico");
  });

  test("healthCheck lento é alerta baixo; rápido não alerta", () => {
    const slow = analyzeReport({}, NOW, { health: { ok: true, status: 200, durationMs: 3500 } });
    assert.equal(slow.alerts.find((x) => x.id === "health-slow")?.severity, "baixa");
    const fast = analyzeReport({}, NOW, { health: { ok: true, status: 200, durationMs: 120 } });
    assert.equal(fast.alerts.length, 0);
    assert.equal(fast.health?.ok, true);
  });
});

describe("monitoramento: robustez", () => {
  test("relatório vazio não quebra e fica saudável", () => {
    const snap = analyzeReport({}, NOW);
    assert.equal(snap.status, "ok");
    assert.deepEqual(snap.gauges, []);
    assert.equal(snap.connectedUsers, null);
  });

  test("resposta que não é objeto é rejeitada", () => {
    assert.throws(() => analyzeReport("<html>login</html>", NOW));
    assert.throws(() => analyzeReport([1, 2], NOW));
  });

  test("Metaspace sem limite (max -1) não vira medidor", () => {
    const snap = analyzeReport({ DETAILED_MEMORY: { Metaspace: { usage: { used: 10, max: -1 } } } }, NOW);
    assert.ok(!snap.gauges.some((g) => g.id === "metaspace"));
  });
});

describe("monitoramento: formatação", () => {
  test("bytes em pt-BR", () => {
    assert.match(formatBytes(53540372332), /^49[,.]9 GB$/);
    assert.equal(formatBytes(512), "512 B");
  });

  test("tempo ativo", () => {
    assert.equal(formatUptime(22289067), "6h 11min");
    assert.equal(formatUptime(45_000), "45s");
    assert.equal(formatUptime(2 * 86_400_000 + 3 * 3_600_000), "2d 3h");
  });
});

describe("monitoramento: serviços de apoio (Environment v2 /monitors)", () => {
  const MONITORS = {
    items: [
      { name: "SOLR_SERVER_AVAILABILITY", status: "FAILURE", sucessRate: 0 },
      { name: "MAIL_SERVER_AVAILABILITY", status: "FAILURE", sucessRate: 0 },
      { name: "OPEN_OFFICE_AVAILABILITY", status: "OK", sucessRate: 100 },
      { name: "VIEWER_AVAILABILITY", status: "NONE" },
    ],
    hasNext: false,
  };

  test("lê status e gera alerta só para falhas", () => {
    const snap = analyzeReport({}, NOW, { monitors: MONITORS });
    assert.equal(snap.services.length, 4);
    assert.equal(snap.services.find((s) => s.key === "VIEWER_AVAILABILITY")?.status, "nao-monitorado");
    const ids = snap.alerts.map((a) => a.id);
    assert.ok(ids.includes("service-SOLR_SERVER_AVAILABILITY"));
    assert.ok(ids.includes("service-MAIL_SERVER_AVAILABILITY"));
    assert.ok(!ids.includes("service-OPEN_OFFICE_AVAILABILITY"));
    assert.ok(!ids.includes("service-VIEWER_AVAILABILITY"));
  });

  test("Solr em falha é severidade média e o e-mail, baixa", () => {
    const snap = analyzeReport({}, NOW, { monitors: MONITORS });
    assert.equal(snap.alerts.find((a) => a.id === "service-SOLR_SERVER_AVAILABILITY")?.severity, "media");
    assert.equal(snap.alerts.find((a) => a.id === "service-MAIL_SERVER_AVAILABILITY")?.severity, "baixa");
  });

  test("formato inesperado vira lista vazia e o resumo cita os serviços", () => {
    assert.equal(analyzeReport({}, NOW, { monitors: "x" }).services.length, 0);
    const md = buildMonitoringSummary(analyzeReport({}, NOW, { monitors: MONITORS }), "QA");
    assert.match(md, /Serviços de apoio/);
    assert.match(md, /Solr.*FALHA/);
  });
});
