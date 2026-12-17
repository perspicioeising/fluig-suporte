import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { average, countByDay, dayKey, greeting, healthGrid, lastDays, requestStats } from "@/modules/dashboard/stats";

// 17/12/2026 15:00 em São Paulo (UTC-3) = 18:00 UTC.
const NOW = Date.UTC(2026, 11, 17, 18, 0, 0);

describe("dias do dashboard (fuso de São Paulo)", () => {
  test("dia segue o fuso, não o UTC", () => {
    // 01:30 UTC do dia 18 ainda é 22:30 do dia 17 em São Paulo.
    assert.equal(dayKey(Date.UTC(2026, 11, 18, 1, 30)), "2026-12-17");
  });

  test("últimos dias em ordem, terminando hoje", () => {
    assert.deepEqual(lastDays(NOW, 3), ["2026-12-15", "2026-12-16", "2026-12-17"]);
    assert.equal(lastDays(NOW, 14).length, 14);
  });

  test("conta por dia e ignora o que está fora do período", () => {
    const days = lastDays(NOW, 3);
    const points = countByDay(["2026-12-17T12:00:00Z", "2026-12-17T13:00:00Z", "2026-12-15T12:00:00Z", "2026-12-01T12:00:00Z"], days);
    assert.deepEqual(points.map((p) => p.value), [1, 0, 2]);
    assert.equal(average(points), 1);
  });
});

describe("chamadas de API", () => {
  test("total, falhas (erro ou HTTP >= 400), taxa e mediana da duração", () => {
    const days = lastDays(NOW, 2);
    const s = requestStats(
      [
        { created_at: "2026-12-17T12:00:00Z", status_code: 200, error: null, duration_ms: 100 },
        { created_at: "2026-12-17T12:01:00Z", status_code: 500, error: null, duration_ms: 300 },
        { created_at: "2026-12-16T12:00:00Z", status_code: null, error: "timeout", duration_ms: null },
        { created_at: "2026-12-16T12:05:00Z", status_code: 204, error: null, duration_ms: 200 },
        { created_at: "2026-11-01T12:00:00Z", status_code: 500, error: null, duration_ms: 9000 },
      ],
      days,
    );
    assert.equal(s.total, 4);
    assert.equal(s.failed, 2);
    assert.equal(s.errorRate, 50);
    assert.equal(s.medianMs, 200);
    assert.deepEqual(s.perDay.map((p) => p.value), [2, 2]);
    assert.deepEqual(s.errorRatePerDay.map((p) => p.value), [50, 50]);
  });

  test("sem chamadas, taxa e mediana ficam vazias", () => {
    const s = requestStats([], lastDays(NOW, 3));
    assert.equal(s.errorRate, null);
    assert.equal(s.medianMs, null);
  });
});

describe("mapa de saúde", () => {
  test("pior situação do dia por ambiente; dia sem coleta fica vazio", () => {
    const days = lastDays(NOW, 2);
    const grid = healthGrid(
      [
        { environment_id: "a", collected_at: "2026-12-17T13:00:00Z", status: "critico" },
        { environment_id: "a", collected_at: "2026-12-17T20:00:00Z", status: "ok" },
        { environment_id: "a", collected_at: "2026-12-16T13:00:00Z", status: "atencao" },
        { environment_id: "b", collected_at: "2026-12-17T13:00:00Z", status: "ok" },
        { environment_id: "zzz", collected_at: "2026-12-17T13:00:00Z", status: "critico" },
      ],
      ["a", "b"],
      days,
    );
    assert.deepEqual(grid.get("a"), ["atencao", "critico"]);
    assert.deepEqual(grid.get("b"), [null, "ok"]);
    assert.equal(grid.has("zzz"), false);
  });
});

describe("saudação", () => {
  test("pela hora de São Paulo", () => {
    assert.equal(greeting(Date.UTC(2026, 11, 17, 12)), "Bom dia"); // 09h
    assert.equal(greeting(NOW), "Boa tarde"); // 15h
    assert.equal(greeting(Date.UTC(2026, 11, 18, 0)), "Boa noite"); // 21h
  });
});
