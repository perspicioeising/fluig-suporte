import { test } from "node:test";
import assert from "node:assert/strict";
import { CatalogSearchSchema, catalogHref, resolvePageSize } from "../src/modules/catalog/types";

test("catálogo: quantidade por página aceita só as opções da lista", () => {
  assert.equal(CatalogSearchSchema.parse({ por: "50" }).por, 50);
  assert.equal(CatalogSearchSchema.parse({ por: "100" }).por, 100);
  assert.equal(CatalogSearchSchema.parse({ por: "37" }).por, undefined);
  assert.equal(CatalogSearchSchema.parse({ por: "abc" }).por, undefined);
  assert.equal(CatalogSearchSchema.parse({}).por, undefined);
});

test("catálogo: URL vale mais que o cookie; cookie inválido cai no padrão", () => {
  assert.equal(resolvePageSize(50, "100"), 50);
  assert.equal(resolvePageSize(undefined, "100"), 100);
  assert.equal(resolvePageSize(undefined, "999"), 20);
  assert.equal(resolvePageSize(undefined, undefined), 20);
});

test("catálogo: link mantém filtros, página e quantidade (padrão fica fora da URL)", () => {
  assert.equal(catalogHref({}), "/catalogo");
  assert.equal(catalogHref({ q: " dataset ", kind: "soap", page: 3, por: 50 }), "/catalogo?q=dataset&kind=soap&page=3&por=50");
  assert.equal(catalogHref({ method: "GET", page: 1, por: 20 }), "/catalogo?method=GET");
  assert.equal(catalogHref({ topic: "datasets", group: "ECMDatasetService" }), "/catalogo?topic=datasets&group=ECMDatasetService");
});
