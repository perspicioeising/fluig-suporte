import { test } from "node:test";
import assert from "node:assert/strict";
import {
  emailMatchesDomain,
  generateInviteToken,
  hashInviteToken,
  inviteState,
  inviteTokenPrefix,
  isInviteTokenShape,
  isTotvsEmail,
  normalizeDomain,
} from "@/modules/workspaces/invite-token";
import { isMissingSchema, pickActiveWorkspace } from "@/modules/workspaces/active";
import { filterStaffUsers, sortStaffWorkspaces } from "@/modules/workspaces/staff-view";

test("token de convite: formato, hash estável e prefixo curto", () => {
  const a = generateInviteToken();
  const b = generateInviteToken();
  assert.notEqual(a, b);
  assert.ok(isInviteTokenShape(a));
  assert.match(a, /^hbi_/);
  assert.equal(hashInviteToken(a), hashInviteToken(a));
  assert.match(hashInviteToken(a), /^[0-9a-f]{64}$/);
  assert.equal(inviteTokenPrefix(a).length, 12);
  assert.ok(a.startsWith(inviteTokenPrefix(a)));
  assert.equal(isInviteTokenShape("hbi_curto"), false);
  assert.equal(isInviteTokenShape("hbw_" + a.slice(4)), false);
  assert.equal(isInviteTokenShape(a + "/../x"), false);
});

test("domínio do convite: normaliza e aceita subdomínios", () => {
  assert.equal(normalizeDomain(" @TOTVS.com.br "), "totvs.com.br");
  assert.equal(normalizeDomain(""), null);
  assert.equal(normalizeDomain("não é domínio"), null);
  assert.equal(normalizeDomain("localhost"), null);
  assert.ok(emailMatchesDomain("a@totvs.com.br", "totvs.com.br"));
  assert.ok(emailMatchesDomain("A@Ext.Totvs.com.br", "totvs.com.br"));
  assert.equal(emailMatchesDomain("a@nottotvs.com.br", "totvs.com.br"), false);
  assert.equal(emailMatchesDomain("a@totvs.com.br.evil.com", "totvs.com.br"), false);
  assert.ok(emailMatchesDomain("qualquer@empresa.com", null));
  assert.equal(emailMatchesDomain("sem-arroba", "totvs.com.br"), false);
});

test("e-mail TOTVS: mesma regra da migration 0025", () => {
  assert.ok(isTotvsEmail("b.hsantos@totvs.com.br"));
  assert.ok(isTotvsEmail("x@ext.totvs.com.br"));
  assert.ok(isTotvsEmail("x@totvs.com"));
  assert.ok(isTotvsEmail("x@fluig.com"));
  assert.equal(isTotvsEmail("x@cliente.com.br"), false);
  assert.equal(isTotvsEmail("x@faketotvs.com"), false);
});

test("situação do link: revogado, vencido, esgotado ou ativo", () => {
  const now = new Date("2026-12-20T12:00:00Z");
  const base = { expires_at: "2026-12-27T12:00:00Z", revoked_at: null, max_uses: null, uses: 3 };
  assert.equal(inviteState(base, now), "ativo");
  assert.equal(inviteState({ ...base, revoked_at: "2026-12-19T00:00:00Z" }, now), "revogado");
  assert.equal(inviteState({ ...base, expires_at: "2026-12-20T11:59:59Z" }, now), "expirado");
  assert.equal(inviteState({ ...base, max_uses: 3 }, now), "esgotado");
  assert.equal(inviteState({ ...base, max_uses: 4 }, now), "ativo");
});

test("workspace ativo: escolhido, senão o mais antigo não arquivado", () => {
  const m = [
    { workspaceId: "b", role: "member" as const, since: "2026-02-01", archived: false },
    { workspaceId: "a", role: "owner" as const, since: "2026-01-01", archived: true },
    { workspaceId: "c", role: "admin" as const, since: "2026-03-01", archived: false },
  ];
  assert.equal(pickActiveWorkspace(m, "c")?.workspaceId, "c");
  assert.equal(pickActiveWorkspace(m, null)?.workspaceId, "b");
  assert.equal(pickActiveWorkspace(m, "a")?.workspaceId, "b", "arquivado não vale como escolha");
  assert.equal(pickActiveWorkspace(m, "zzz")?.workspaceId, "b", "sem participação, ignora o cookie");
  assert.equal(pickActiveWorkspace([m[1]], null)?.workspaceId, "a", "só arquivado: usa assim mesmo");
  assert.equal(pickActiveWorkspace([], "a"), null);
});

test("migration ausente é reconhecida pelo código do erro", () => {
  assert.ok(isMissingSchema({ code: "42703", message: "column workspaces.kind does not exist" }));
  assert.ok(isMissingSchema({ code: "42P01" }));
  assert.ok(isMissingSchema({ code: "PGRST205", message: "Could not find the table" }));
  assert.equal(isMissingSchema({ code: "23505", message: "duplicate key" }), false);
  assert.equal(isMissingSchema(null), false);
});

test("tela do staff: filtros de pessoas e ordem dos workspaces", () => {
  const ws = [
    { id: "p", name: "Ana - workspace", kind: "pessoal" as const, archived: false },
    { id: "t", name: "Suporte Prime", kind: "time" as const, archived: false },
    { id: "c", name: "Cliente X", kind: "cliente" as const, archived: false },
    { id: "z", name: "Antigo", kind: "time" as const, archived: true },
  ];
  const byId = new Map(ws.map((w) => [w.id, w]));
  const users = [
    { name: "Ana", email: "ana@totvs.com.br", memberships: [{ workspaceId: "p" }] },
    { name: "Bia", email: "bia@totvs.com.br", memberships: [{ workspaceId: "t" }] },
    { name: null, email: "caio@x.com", memberships: [] },
    { name: "Duda", email: "duda@totvs.com.br", memberships: [{ workspaceId: "z" }] },
  ];
  assert.deepEqual(filterStaffUsers(users, byId, "", "sem-time").map((u) => u.email), ["ana@totvs.com.br", "caio@x.com", "duda@totvs.com.br"]);
  assert.deepEqual(filterStaffUsers(users, byId, "", "sem-workspace").map((u) => u.email), ["caio@x.com", "duda@totvs.com.br"]);
  assert.deepEqual(filterStaffUsers(users, byId, "prime", "todos").map((u) => u.name), ["Bia"]);
  assert.deepEqual(sortStaffWorkspaces(ws).map((w) => w.id), ["t", "c", "p", "z"]);
});

test("excluir workspace: lista o que sobrou e fica vazio sem dados", async () => {
  const { leftoverSummary } = await import("@/modules/workspaces/staff-view");
  assert.equal(leftoverSummary({ workspace_members: 0, fluig_environments: 0, request_history: 0 }), "");
  assert.equal(leftoverSummary({}), "");
  assert.equal(
    leftoverSummary({ ai_conversations: 2, collections: 1, request_history: 1 }),
    "2 conversas do assistente, 1 registro do histórico, 1 coleção",
  );
});

test("paginação da visão Pessoas: fatia, total e página fora do intervalo", async () => {
  const { paginate } = await import("@/modules/workspaces/staff-view");
  const list = Array.from({ length: 32 }, (_, i) => i);
  assert.deepEqual(paginate(list, 1, 15).items, list.slice(0, 15));
  assert.equal(paginate(list, 1, 15).pages, 3);
  assert.deepEqual(paginate(list, 3, 15).items, [30, 31]);
  assert.equal(paginate(list, 9, 15).page, 3);
  assert.equal(paginate(list, 0, 15).page, 1);
  assert.deepEqual(paginate([], 1, 15), { items: [], page: 1, pages: 1 });
});
