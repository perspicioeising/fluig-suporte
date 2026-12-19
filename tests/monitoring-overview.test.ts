import { test } from "node:test";
import assert from "node:assert/strict";
import { kpiTrend, spanLabel, statusSubtitle } from "../src/modules/monitoring/overview";
import type { TrendPoint } from "../src/modules/monitoring/trend";

const H = 3_600_000;
const T0 = Date.UTC(2026, 11, 19, 0, 0);
function pt(h: number, users: number, node: string | null = null): TrendPoint {
  return {
    at: T0 + h * H,
    status: "ok",
    heapUsed: null,
    heapMax: null,
    memoryUsed: null,
    memoryTotal: null,
    diskUsed: null,
    diskTotal: null,
    logSize: null,
    users,
    threads: null,
    alerts: 0,
    servicesFailing: null,
    heapPeak: null,
    metaspaceUsed: null,
    metaspaceMax: null,
    threadsPeak: null,
    healthMs: null,
    clusterNode: node,
  };
}

test("tendência: só as últimas 24 h e, em cluster, só o nó da coleta", () => {
  const pts = [pt(0, 5), pt(10, 100, "A"), pt(20, 999, "B"), pt(30, 150, "A"), pt(34, 180, "A")];
  const a = kpiTrend(pts, (p) => p.users, "A");
  // 10 h ficou fora da janela (34 - 24 = 10 é o limite, inclusive), B não entra.
  assert.deepEqual(a.values.map((v) => v.value), [100, 150, 180]);
  assert.equal(a.delta, 80);
  assert.equal(a.spanMs, 24 * H);
  const one = kpiTrend([pt(0, 1, "A")], (p) => p.users, "A");
  assert.equal(one.delta, null);
  assert.equal(kpiTrend([], (p) => p.users, null).values.length, 0);
});

test("rótulos de período e da situação", () => {
  assert.equal(spanLabel(24 * H), "24 h");
  assert.equal(spanLabel(40 * 60_000), "40 min");
  assert.equal(statusSubtitle([]), "Nenhum alerta pelas regras atuais.");
  assert.equal(statusSubtitle([{ id: "x", severity: "baixa", title: "t", detail: "d" }]), "1 ponto de atenção (baixa)");
  assert.equal(
    statusSubtitle([
      { id: "a", severity: "media", title: "t", detail: "d" },
      { id: "b", severity: "alta", title: "t", detail: "d" },
      { id: "c", severity: "media", title: "t", detail: "d" },
    ]),
    "3 pontos de atenção: 1 alta, 2 média",
  );
});

test("resumo dividido em título, introdução e seções", async () => {
  const { splitSummary } = await import("../src/modules/monitoring/overview");
  const r = splitSummary("# Monitoramento — X\nColetado em hoje.\n\n## Alertas\n- a\n- b\n\n## Vazia\n\n## Artefatos\n- Apps: 1");
  assert.equal(r.title, "Monitoramento — X");
  assert.equal(r.intro, "Coletado em hoje.");
  assert.deepEqual(r.sections, [
    { title: "Alertas", body: "- a\n- b" },
    { title: "Artefatos", body: "- Apps: 1" },
  ]);
});
