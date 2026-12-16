import { test } from "node:test";
import assert from "node:assert/strict";
import { isPerPageSource, planDocumentMatch, planStaleSources, urlFragment } from "../scripts/ingest/lib/doc-identity";
import { includedSectionIds, platformSectionIds } from "../scripts/ingest/central-help";

const OLD = "https://centraldeatendimento.totvs.com/hc/pt-br/articles/123-Fluig-Titulo-antigo";
const NEW = "https://centraldeatendimento.totvs.com/hc/pt-br/articles/123-Fluig-Titulo-novo";

test("doc-identity: só Central e TDN são fontes de uma página", () => {
  assert.equal(isPerPageSource("central-43873030709015"), true);
  assert.equal(isPerPageSource("tdn-73084007"), true);
  assert.equal(isPerPageSource("tdn-fluig-api"), true);
  assert.equal(isPerPageSource("app-help"), false);
  assert.equal(isPerPageSource("fluig-agent-skills"), false);
  assert.equal(isPerPageSource("api-fluig-latest"), false);
});

test("doc-identity: fragmento da URL", () => {
  assert.equal(urlFragment("https://tdn.totvs.com/pages/viewpage.action?pageId=1#introducao"), "introducao");
  assert.equal(urlFragment("https://tdn.totvs.com/pages/viewpage.action?pageId=1"), "");
});

test("doc-identity: documento novo quando a fonte ainda não tem nada", () => {
  assert.deepEqual(planDocumentMatch([], NEW), { keepId: null, previousUrl: null, deleteIds: [] });
});

test("doc-identity: URL nova atualiza o registro existente", () => {
  assert.deepEqual(planDocumentMatch([{ id: "a", url: OLD }], NEW), { keepId: "a", previousUrl: OLD, deleteIds: [] });
});

test("doc-identity: mesma URL mantém o registro, sem mudança", () => {
  assert.deepEqual(planDocumentMatch([{ id: "a", url: NEW }], NEW), { keepId: "a", previousUrl: null, deleteIds: [] });
});

test("doc-identity: duplicata deixada por URL antiga é apagada, preferindo a URL atual", () => {
  const plan = planDocumentMatch([{ id: "a", url: OLD }, { id: "b", url: NEW }], NEW);
  assert.deepEqual(plan, { keepId: "b", previousUrl: null, deleteIds: ["a"] });
});

test("doc-identity: introdução (#introducao) e página não se confundem", () => {
  const page = "https://tdn.totvs.com/pages/viewpage.action?pageId=9";
  const existing = [
    { id: "pagina", url: page },
    { id: "intro", url: `${page}#introducao` },
  ];
  assert.deepEqual(planDocumentMatch(existing, `${page}#introducao`), { keepId: "intro", previousUrl: null, deleteIds: [] });
  assert.deepEqual(planDocumentMatch(existing, page), { keepId: "pagina", previousUrl: null, deleteIds: [] });
});

test("doc-identity: remove artigos que sumiram da Central", () => {
  const stored = ["central-1", "central-2", "central-3", "central-4", "central-5", "central-6"];
  assert.deepEqual(planStaleSources(stored, ["central-1", "central-2", "central-3", "central-4", "central-5"]), { remove: ["central-6"], skipped: null });
  assert.deepEqual(planStaleSources(stored, stored), { remove: [], skipped: null });
});

test("doc-identity: --remove-stale libera a remoção acima de 20%, mas nunca com listagem vazia", () => {
  const stored = ["central-1", "central-2", "central-3"];
  assert.deepEqual(planStaleSources(stored, ["central-9"], true), { remove: stored, skipped: null });
  assert.equal(planStaleSources(stored, [], true).remove.length, 0);
});

test("central: Plataforma, Identity, ESB e ECM com as subseções; iPaaS fica de fora", () => {
  const sections = [
    { id: 1, name: "TOTVS Fluig Plataforma", parent_section_id: null },
    { id: 2, name: "Processos", parent_section_id: 1 },
    { id: 3, name: "Sub de processos", parent_section_id: 2 },
    { id: 4, name: "TOTVS Fluig - Identity", parent_section_id: null },
    { id: 5, name: "Usuários", parent_section_id: 4 },
    { id: 6, name: "TOTVS ESB", parent_section_id: null },
    { id: 7, name: "TOTVS ECM", parent_section_id: null },
    { id: 8, name: "TOTVS iPaaS", parent_section_id: null },
    { id: 9, name: "Integrações", parent_section_id: 8 },
  ];
  assert.deepEqual([...platformSectionIds(sections)].sort(), [1, 2, 3]);
  assert.equal(platformSectionIds(sections, "Inexistente").size, 0);
  assert.deepEqual([...includedSectionIds(sections)].sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7]);
});

test("doc-identity: listagem vazia ou incompleta não remove nada", () => {
  const stored = ["central-1", "central-2", "central-3", "central-4", "central-5"];
  assert.equal(planStaleSources(stored, []).remove.length, 0);
  assert.ok(planStaleSources(stored, []).skipped);
  const partial = planStaleSources(stored, ["central-1", "central-2"]);
  assert.equal(partial.remove.length, 0);
  assert.match(partial.skipped ?? "", /provável falha/);
});
