import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { projectDiskFull, type TrendPoint } from "../src/modules/monitoring/trend";

const GB = 1024 ** 3;
const DAY = 86_400_000;
const p = (day: number, usedGb: number, totalGb = 100): TrendPoint => ({
  at: 1_800_000_000_000 + day * DAY,
  status: "ok",
  heapUsed: null,
  heapMax: null,
  memoryUsed: null,
  memoryTotal: null,
  diskUsed: usedGb * GB,
  diskTotal: totalGb * GB,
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
});

describe("projeção de disco", () => {
  it("crescimento de 2 GB/dia com 20 GB livres enche em ~10 dias", () => {
    const r = projectDiskFull([p(0, 74), p(1, 76), p(2, 78), p(3, 80)]);
    assert.equal(r.kind, "enche");
    if (r.kind === "enche") {
      assert.ok(Math.abs(r.days - 10) < 0.01);
      assert.ok(Math.abs(r.growthPerDay - 2 * GB) < 1);
    }
  });

  it("sem crescimento é estável e queda também", () => {
    assert.equal(projectDiskFull([p(0, 50), p(1, 50), p(2, 50)]).kind, "estavel");
    assert.equal(projectDiskFull([p(0, 60), p(1, 55), p(2, 50)]).kind, "estavel");
  });

  it("poucos pontos ou janela curta não projeta", () => {
    assert.equal(projectDiskFull([p(0, 50), p(1, 60)]).kind, "insuficiente");
    assert.equal(projectDiskFull([p(0, 50), p(0.05, 51), p(0.1, 52)]).kind, "insuficiente");
  });
});
