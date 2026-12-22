import { test } from "node:test";
import assert from "node:assert/strict";
import { filterOptions, parseRecent, pushRecent, resolveEnvironmentId, type EnvironmentOption } from "../src/modules/environments/selection-shared";
import { hasPortalAccess } from "../src/modules/environments/constants";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";

const opt = (id: string, name: string, host: string): EnvironmentOption => ({
  id,
  name,
  host,
  workspace: name.startsWith("Cliente") ? "ACME" : null,
  authType: "basic",
  active: true,
  hasCredentials: true,
  portal: true,
  status: null,
});

test("seleção: URL tem prioridade, depois o cabeçalho, depois o primeiro que a tela aceita", () => {
  const cands = [{ id: A }, { id: B }];
  assert.equal(resolveEnvironmentId(cands, B, A), B);
  assert.equal(resolveEnvironmentId(cands, undefined, B), B);
  assert.equal(resolveEnvironmentId(cands, C, null), A); // link para ambiente que a tela não aceita
  assert.equal(resolveEnvironmentId(cands, undefined, C), A);
  assert.equal(resolveEnvironmentId([], undefined, A), null);
});

test("seleção: recentes sem repetir, no máximo 6, só ids válidos", () => {
  assert.deepEqual(pushRecent([A, B], B), [B, A]);
  assert.deepEqual(parseRecent(`${A},lixo,${B}`), [A, B]);
  assert.deepEqual(parseRecent(undefined), []);
  const many = Array.from({ length: 8 }, (_, i) => `${String(i).repeat(8)}-1111-4111-8111-111111111111`);
  assert.equal(many.reduce((l, id) => pushRecent(l, id), [] as string[]).length, 6);
});

test("seleção: busca por nome ou endereço, sem acento e com várias palavras", () => {
  const list = [opt(A, "Cliente São Paulo · Produção", "sp.fluig.com"), opt(B, "QA-182", "182.qafluig.com"), opt(C, "Homologação", "hml.cliente.com")];
  assert.deepEqual(filterOptions(list, "sao producao").map((o) => o.id), [A]);
  assert.deepEqual(filterOptions(list, "qafluig").map((o) => o.id), [B]);
  assert.equal(filterOptions(list, "").length, 3);
  assert.equal(filterOptions(list, "inexistente").length, 0);
  assert.deepEqual(filterOptions(list, "acme").map((o) => o.id), [A]); // busca pelo cliente
});

test("acesso ao portal: Basic com credencial ou outro tipo com o acesso cadastrado", () => {
  assert.equal(hasPortalAccess({ auth_type: "basic", has_credentials: true }), true);
  assert.equal(hasPortalAccess({ auth_type: "basic", has_credentials: false }), false);
  assert.equal(hasPortalAccess({ auth_type: "oauth1", has_credentials: true }), false);
  assert.equal(hasPortalAccess({ auth_type: "oauth1", has_credentials: true, has_portal_credentials: true }), true);
});

test("requirementFor: Monitoramento e DevTools pedem portal; Catálogo pede API; o resto, nada", async () => {
  const { requirementFor } = await import("../src/modules/environments/selection-shared");
  assert.equal(requirementFor("/monitoramento", null)?.need, "portal");
  assert.equal(requirementFor("/analise", "devtools")?.need, "portal");
  assert.equal(requirementFor("/analise", "logs"), null);
  assert.equal(requirementFor("/catalogo/abc", null)?.need, "api");
  assert.equal(requirementFor("/dashboard", null), null);
});

test("unmetReason: inativo sempre; sem portal só onde a tela pede portal; sem credencial no Catálogo", async () => {
  const { unmetReason, requirementFor } = await import("../src/modules/environments/selection-shared");
  const base = opt(A, "QA", "qa.fluig.io");
  const monit = requirementFor("/monitoramento", null);
  const cat = requirementFor("/catalogo", null);
  assert.equal(unmetReason(base, monit), null);
  assert.match(unmetReason({ ...base, active: false }, null) ?? "", /Inativo/);
  assert.match(unmetReason({ ...base, portal: false }, monit) ?? "", /portal/);
  assert.equal(unmetReason({ ...base, portal: false }, null), null);
  assert.match(unmetReason({ ...base, portal: false, hasCredentials: false }, cat) ?? "", /credenciais/);
  assert.equal(unmetReason({ ...base, hasCredentials: false }, cat), null, "o portal basta para o SOAP");
});

test("matchesFilter: favoritos, com alerta, clientes e testes", async () => {
  const { matchesFilter } = await import("../src/modules/environments/selection-shared");
  const o = opt(A, "QA", "qa.fluig.io");
  assert.ok(matchesFilter(o, "todos", []));
  assert.ok(matchesFilter(o, "favoritos", [A]));
  assert.ok(!matchesFilter(o, "favoritos", [B]));
  assert.ok(!matchesFilter(o, "alerta", []));
  assert.ok(matchesFilter({ ...o, status: "critico" }, "alerta", []));
  assert.ok(matchesFilter({ ...o, status: "atencao" }, "alerta", []));
  assert.ok(!matchesFilter(o, "clientes", []));
  assert.ok(matchesFilter({ ...o, kind: "cliente" }, "clientes", []));
  assert.ok(matchesFilter(o, "testes", []), "sem tipo conta como teste");
  assert.ok(!matchesFilter({ ...o, kind: "cliente" }, "testes", []));
});
