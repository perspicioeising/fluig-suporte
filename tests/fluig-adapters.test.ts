import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { runDataset } from "../fluig/adapters/inspector-actions";

// Adaptadores do widget do Fluig: mesmo pedido que a tela do Fluig Hubble envia, com o fetch do navegador.
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function fakeFetch(body: unknown, status = 200) {
  const urls: string[] = [];
  globalThis.fetch = (async (url: string | URL) => {
    urls.push(String(url));
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return urls;
}

test("consulta: aceita o ambiente fixo do widget (não UUID) e lê o resultado", async () => {
  const urls = fakeFetch({ columns: ["a"], values: [{ a: 1 }, { a: null }] });
  const r = await runDataset({ environmentId: "fluig-widget", datasetId: "AccessLog", fields: [], constraints: [], orderBy: "", limit: 100 });
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.deepEqual(r.result, { columns: ["a"], rows: [{ a: "1" }, { a: null }] });
  assert.match(urls[0], /^\/dataset\/api\/v2\/dataset-handle\/search\?datasetId=AccessLog/);
});

test("consulta: continua validando o pedido (nome de dataset inválido)", async () => {
  fakeFetch({ values: [] });
  const r = await runDataset({ environmentId: "fluig-widget", datasetId: "x y<script>", fields: [], constraints: [], limit: 100 });
  assert.equal(r.ok, false);
});

test("consulta: erro do Fluig vira mensagem", async () => {
  fakeFetch({ message: "Dataset não encontrado" }, 404);
  const r = await runDataset({ environmentId: "fluig-widget", datasetId: "naoExiste", fields: [], constraints: [], limit: 10 });
  assert.equal(r.ok, false);
});
