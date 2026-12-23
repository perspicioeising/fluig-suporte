import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchDatasetList, fetchDatasetRaw, scanCustomDatasets, type FluigGet } from "../src/modules/inspector/dataset-fetch";

// Transporte falso: responde por regra sobre o caminho e registra as chamadas.
function fakeGet(respond: (path: string) => { status: number; json: unknown }) {
  const calls: string[] = [];
  const get: FluigGet = async (paths) => {
    calls.push(...paths);
    return paths.map(respond);
  };
  return { get, calls };
}

const ds = (id: string, extra: Record<string, unknown> = {}) => ({
  datasetId: id,
  datasetDescription: `desc ${id}`,
  type: "CUSTOM",
  active: true,
  datasetImpl: "function createDataset(){ var d = DatasetBuilder.newDataset(); d.addColumn('A'); return d; }",
  ...extra,
});

test("varredura: para na página sem hasNext, ignora não customizados e ordena", async () => {
  const { get, calls } = fakeGet((p) => {
    const page = Number(/page=(\d+)/.exec(p)?.[1]);
    if (page === 1) return { status: 200, json: { items: [ds("dsB"), ds("colleague", { type: "BUILTIN" })], hasNext: true } };
    if (page === 2) return { status: 200, json: { items: [ds("dsA")], hasNext: false } };
    return { status: 200, json: { items: [], hasNext: false } };
  });
  const r = await scanCustomDatasets(get);
  assert.ok(r.ok);
  assert.deepEqual(r.items.map((i) => i.id), ["dsA", "dsB"]);
  assert.ok(calls.every((c) => c.includes("expand=datasetImpl")));
  assert.equal(calls.length, 3, "uma rodada de 3 páginas em paralelo");
});

test("varredura: página que falha com o código é relida sem o código", async () => {
  const { get, calls } = fakeGet((p) =>
    p.includes("expand=datasetImpl") ? { status: 500, json: { message: "grande demais" } } : { status: 200, json: { items: [ds("dsX", { datasetImpl: undefined })], hasNext: false } },
  );
  const r = await scanCustomDatasets(get);
  assert.ok(r.ok);
  assert.deepEqual(r.items.map((i) => i.id), ["dsX"]);
  assert.ok(calls.some((c) => !c.includes("expand=datasetImpl")));
});

test("varredura: falha de transporte sem nenhum item devolve o erro", async () => {
  const get: FluigGet = async () => ({ error: "sem rede" });
  assert.deepEqual(await scanCustomDatasets(get), { ok: false, error: "sem rede" });
});

test("dataset pelo código exato, sem diferenciar maiúsculas", async () => {
  const { get } = fakeGet(() => ({ status: 200, json: { items: [ds("dsClientesOld"), ds("dsClientes")] } }));
  const r = await fetchDatasetRaw(get, "DSCLIENTES");
  assert.ok(r.ok);
  assert.equal(r.raw.datasetId, "dsClientes");
  const none = await fetchDatasetRaw(get, "dsOutro");
  assert.equal(none.ok, false);
});

test("lista: só metadados, descrição vazia vira null, ordenada", async () => {
  const { get } = fakeGet(() => ({ status: 200, json: { items: [ds("b", { datasetDescription: "  " }), ds("a", { active: false })] } }));
  const r = await fetchDatasetList(get);
  assert.ok(r.ok);
  assert.deepEqual(r.items, [
    { id: "a", description: "desc a", type: "CUSTOM", active: false },
    { id: "b", description: null, type: "CUSTOM", active: true },
  ]);
});
