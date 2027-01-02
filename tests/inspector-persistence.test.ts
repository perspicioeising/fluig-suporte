import { test } from "node:test";
import assert from "node:assert/strict";
import { clearDevtools, loadDevtools, saveDevtools } from "../src/modules/inspector/persistence";

/** sessionStorage mínimo em memória (o executor de testes roda no Node, sem navegador). */
function fakeStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  };
}

test("clearDevtools: apaga as consultas do DevTools de todos os ambientes e mantém o resto", () => {
  const storage = fakeStorage();
  (globalThis as { sessionStorage?: Storage }).sessionStorage = storage;
  try {
    saveDevtools("solicitacao", "amb-1", { numero: 123, outcome: { campos: { cpf: "x" } } });
    saveDevtools("dataset", "amb-2", { nome: "dsClientes", outcome: { linhas: [1, 2] } });
    saveDevtools("raio-x", "amb-1", { numero: 9 });
    storage.setItem("fis:catalog:last-search", "/catalogo?q=x");
    storage.setItem("fluig.support.groups.v1", "[]");

    assert.equal(clearDevtools(), 3);
    assert.equal(loadDevtools("solicitacao", "amb-1"), null);
    assert.equal(loadDevtools("dataset", "amb-2"), null);
    assert.equal(loadDevtools("raio-x", "amb-1"), null);
    assert.equal(storage.getItem("fis:catalog:last-search"), "/catalogo?q=x");
    assert.equal(storage.getItem("fluig.support.groups.v1"), "[]");
    assert.equal(clearDevtools(), 0);
  } finally {
    delete (globalThis as { sessionStorage?: Storage }).sessionStorage;
  }
});

test("clearDevtools: sem sessionStorage (servidor) não quebra", () => {
  assert.equal(clearDevtools(), 0);
});
