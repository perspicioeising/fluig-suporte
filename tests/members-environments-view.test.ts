import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { countLabel } from "@/lib/plural";
import { canRemoveMember, sortMembers, splitClients } from "@/modules/workspaces/members-view";
import { EMPTY_FILTERS, countEnvironments, filterEnvironments, groupByClient } from "@/modules/environments/environments-view";
import type { EnvironmentSummary } from "@/modules/environments/constants";

describe("textos com plural", () => {
  test("singular só para 1", () => {
    assert.equal(countLabel(1, "ambiente", "ambientes"), "1 ambiente");
    assert.equal(countLabel(0, "ambiente", "ambientes"), "0 ambientes");
    assert.equal(countLabel(1234, "membro", "membros"), "1.234 membros");
  });
});

describe("tela de Membros", () => {
  const m = (role: "owner" | "admin" | "member" | "viewer", name: string | null, email: string) => ({ role, name, email });

  test("ordena por papel (owner primeiro) e depois por nome ou e-mail", () => {
    const sorted = sortMembers([m("member", null, "zeca@x.com"), m("owner", "Bruno", "b@x.com"), m("admin", null, "ana@x.com"), m("member", "Carla", "c@x.com"), m("owner", "Alice", "a@x.com")]);
    assert.deepEqual(
      sorted.map((x) => x.name ?? x.email),
      ["Alice", "Bruno", "ana@x.com", "Carla", "zeca@x.com"],
    );
  });

  test("owner só pode ser removido se houver outro e quem remove puder mexer em owner", () => {
    assert.equal(canRemoveMember({ role: "member" }, 1, false), true);
    assert.equal(canRemoveMember({ role: "owner" }, 1, true), false);
    assert.equal(canRemoveMember({ role: "owner" }, 2, false), false);
    assert.equal(canRemoveMember({ role: "owner" }, 2, true), true);
  });

  test("separa os clientes de que o usuário participa dos demais", () => {
    const { mine, others } = splitClients([
      { id: "a", myRole: null },
      { id: "b", myRole: "owner" as const },
      { id: "c", myRole: null },
    ]);
    assert.deepEqual(mine.map((c) => c.id), ["b"]);
    assert.deepEqual(others.map((c) => c.id), ["a", "c"]);
  });
});

describe("tela de Ambientes", () => {
  const env = (over: Partial<EnvironmentSummary>): EnvironmentSummary => ({
    id: over.name ?? "x",
    name: "x",
    base_url: "https://x.fluig.com",
    auth_type: "basic",
    has_credentials: true,
    is_active: true,
    allow_write_methods: false,
    workspace_id: "w1",
    workspace_name: "Cliente A",
    ...over,
  });
  const list = [
    env({ name: "QA", workspace_id: "w2", workspace_name: "Cliente B" }),
    env({ name: "Produção", allow_write_methods: true }),
    env({ name: "Homolog", has_credentials: false }),
    env({ name: "Antigo", is_active: false, workspace_id: "w2", workspace_name: "Cliente B" }),
    env({ name: "Público", auth_type: "none", has_credentials: false, workspace_id: "w3", workspace_name: "Aurora" }),
  ];

  test("contagens do resumo", () => {
    assert.deepEqual(countEnvironments(list), { total: 5, ativos: 4, inativos: 1, semCredencial: 1, escrita: 1 });
  });

  test("filtros combinam busca, cliente, situação e autenticação", () => {
    const names = (f: Partial<typeof EMPTY_FILTERS>) => filterEnvironments(list, { ...EMPTY_FILTERS, ...f }).map((e) => e.name);
    assert.deepEqual(names({ status: "sem-credencial" }), ["Homolog"]);
    assert.deepEqual(names({ status: "escrita" }), ["Produção"]);
    assert.deepEqual(names({ client: "w2" }), ["QA", "Antigo"]);
    assert.deepEqual(names({ query: "cliente b ativo" }), []);
    assert.deepEqual(names({ query: "producao" }), ["Produção"]);
    assert.deepEqual(names({ auth: "none" }), ["Público"]);
  });

  test("agrupa por cliente em ordem alfabética, com o cliente do ambiente em uso primeiro", () => {
    assert.deepEqual(
      groupByClient(list).map((g) => [g.name, g.items.map((e) => e.name)]),
      [
        ["Aurora", ["Público"]],
        ["Cliente A", ["Homolog", "Produção"]],
        ["Cliente B", ["Antigo", "QA"]],
      ],
    );
    assert.equal(groupByClient(list, "QA")[0].name, "Cliente B");
  });
});

test("cadastro de ambiente: caixas desmarcadas (ausentes no formulário) valem false", async () => {
  const { EnvironmentSchema } = await import("@/modules/environments/schemas");
  const base = { name: "x", base_url: "https://cliente.fluig.cloudtotvs.com.br", auth_type: "basic", monitoring_interval_minutes: "15" };
  const off = EnvironmentSchema.safeParse(base);
  assert.ok(off.success, "sem as caixas o formulário precisa passar");
  assert.equal(off.data?.allow_write_methods, false);
  assert.equal(off.data?.is_active, false);
  const on = EnvironmentSchema.safeParse({ ...base, allow_write_methods: "on", is_active: "on" });
  assert.equal(on.data?.allow_write_methods, true);
  assert.equal(on.data?.is_active, true);
});
