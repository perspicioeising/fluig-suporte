import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { trimTrendForWidget, WIDGET_TREND_MAX_POINTS } from "../src/modules/widget-api/monitoring-view";
import type { TrendPoint } from "../src/modules/monitoring/trend";
import { hubbleFetch } from "../fluig/runtime/hubble-fetch";

const DAY = 86_400_000;
const point = (at: number) => ({ at }) as TrendPoint;

test("histórico do widget: só os últimos 7 dias", () => {
  const now = 100 * DAY;
  const trend = { available: true as const, points: [point(now - 10 * DAY), point(now - 6 * DAY), point(now - 1000)], previous: null };
  const r = trimTrendForWidget(trend, now);
  assert.ok(r.available);
  assert.deepEqual(r.points.map((p) => p.at), [now - 6 * DAY, now - 1000]);
});

test("histórico do widget: acima do teto, uma a cada N e a mais recente sempre fica", () => {
  const now = 100 * DAY;
  const points = Array.from({ length: 2500 }, (_, i) => point(now - (2500 - i) * 60_000));
  const r = trimTrendForWidget({ available: true as const, points }, now);
  assert.ok(r.available);
  assert.ok(r.points.length <= WIDGET_TREND_MAX_POINTS);
  assert.equal(r.points.at(-1)?.at, points.at(-1)?.at);
});

test("histórico indisponível passa como está", () => {
  const t = { available: false as const, reason: "x" };
  assert.equal(trimTrendForWidget(t), t);
});

// fetch do widget: rotas do Fluig Hubble pelo dsHubble (DatasetFactory falso), o resto segue para o fetch.
const g = globalThis as Record<string, unknown>;
afterEach(() => {
  delete g.DatasetFactory;
  delete g.ConstraintType;
});

function fakeDataset(reply: (acao: string, payload: unknown) => unknown) {
  const calls: { acao: string; payload: unknown }[] = [];
  g.ConstraintType = { MUST: 1 };
  g.DatasetFactory = {
    createConstraint: (field: string, value: string) => ({ field, value }),
    getDataset: (_n: string, _f: unknown, cons: { field: string; value: string }[], _o: unknown, cb: { success: (d: unknown) => void }) => {
      const acao = cons[0].value;
      const payload = cons[1] ? JSON.parse(cons[1].value) : undefined;
      calls.push({ acao, payload });
      cb.success({ values: [{ RESULT: JSON.stringify(reply(acao, payload)) }] });
    },
  };
  return calls;
}

test("chat do log: vira a ação chat-log e devolve os eventos em NDJSON", async () => {
  const calls = fakeDataset(() => ({ ok: true, events: [{ type: "meta", sources: [] }, { type: "delta", text: "oi" }] }));
  const res = await hubbleFetch("/api/support/chat", { method: "POST", body: JSON.stringify({ message: "x" }) });
  assert.deepEqual(calls, [{ acao: "chat-log", payload: { message: "x" } }]);
  assert.match(res.headers.get("content-type") ?? "", /ndjson/);
  assert.deepEqual((await res.text()).trim().split("\n").map((l) => JSON.parse(l).type), ["meta", "delta"]);
});

test("soluções: JSON igual ao da rota do Fluig Hubble (sem o ok do widget)", async () => {
  fakeDataset(() => ({ ok: true, solutions: [{ issueId: "a" }] }));
  const res = await hubbleFetch("/api/support/solutions", { method: "POST", body: "{}" });
  assert.deepEqual(await res.json(), { solutions: [{ issueId: "a" }] });
});

test("erro do Fluig Hubble: resposta não ok com a mensagem em JSON", async () => {
  fakeDataset(() => ({ ok: false, error: "Limite atingido." }));
  const res = await hubbleFetch("/api/support/log-citations", { method: "POST", body: "{}" });
  assert.equal(res.ok, false);
  assert.deepEqual(await res.json(), { error: "Limite atingido." });
});

test("outros endereços seguem para o fetch do navegador", async () => {
  const real = globalThis.fetch;
  const seen: string[] = [];
  globalThis.fetch = (async (u: string) => {
    seen.push(u);
    return new Response("{}");
  }) as typeof fetch;
  try {
    await hubbleFetch("/dataset/api/v2/datasets");
    assert.deepEqual(seen, ["/dataset/api/v2/datasets"]);
  } finally {
    globalThis.fetch = real;
  }
});
