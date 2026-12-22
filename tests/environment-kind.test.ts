import { test } from "node:test";
import assert from "node:assert/strict";
import { EnvironmentSchema } from "../src/modules/environments/schemas";
import { EMPTY_FILTERS, filterEnvironments } from "../src/modules/environments/environments-view";
import type { EnvironmentSummary } from "../src/modules/environments/constants";

const base = { base_url: "https://x.fluig.io", auth_type: "basic", monitoring_interval_minutes: "15" };

test("nome do ambiente vai em maiúsculas (com acento) e sem espaços repetidos", () => {
  const r = EnvironmentSchema.parse({ ...base, name: "  cinema são luís   homologação " });
  assert.equal(r.name, "CINEMA SÃO LUÍS HOMOLOGAÇÃO");
});

test("tipo do ambiente: cliente ou teste; ausente ou inválido vira teste", () => {
  assert.equal(EnvironmentSchema.parse({ ...base, name: "a", environment_kind: "cliente" }).environment_kind, "cliente");
  assert.equal(EnvironmentSchema.parse({ ...base, name: "a" }).environment_kind, "teste");
  assert.equal(EnvironmentSchema.parse({ ...base, name: "a", environment_kind: "x" }).environment_kind, "teste");
});

test("filtro por tipo; sem a coluna, o ambiente conta como teste", () => {
  const env = (id: string, kind?: "cliente" | "teste"): EnvironmentSummary => ({ id, name: id, base_url: "https://x", auth_type: "basic", has_credentials: true, is_active: true, allow_write_methods: false, environment_kind: kind });
  const list = [env("A", "cliente"), env("B", "teste"), env("C")];
  assert.deepEqual(filterEnvironments(list, { ...EMPTY_FILTERS, kind: "cliente" }).map((e) => e.id), ["A"]);
  assert.deepEqual(filterEnvironments(list, { ...EMPTY_FILTERS, kind: "teste" }).map((e) => e.id), ["B", "C"]);
  assert.equal(filterEnvironments(list, EMPTY_FILTERS).length, 3);
});
