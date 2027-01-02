import { test } from "node:test";
import assert from "node:assert/strict";
import { createIssueAccumulator, isSlowMonitorLine, KNOWN_ISSUES } from "@/modules/support/known-issues";
import { parseLog } from "@/modules/support/log-parser";

const idsOf = (log: string) => {
  const acc = createIssueAccumulator();
  for (const e of parseLog(log).events) acc.feed(e);
  return acc.result().map((f) => f.issue.id);
};
const line = (level: string, cat: string, msg: string) => `2026-12-11 08:00:00,000 ${level.padEnd(5)} [${cat}] (default task-1) ${msg}`;

test("regras novas têm artigo oficial e passos de investigação", () => {
  for (const id of ["indexer-solr-remote-error", "timezone-server-db-mismatch", "dataset-sync-already-running", "dataset-no-permission", "api-resource-access-denied", "identity-ws-auth-401", "form-file-not-found", "hapi-set-automatic-decision-deprecated"]) {
    const k = KNOWN_ISSUES.find((i) => i.id === id);
    assert.ok(k, id);
    assert.match(k.reference ?? "", /^https:\/\/(centraldeatendimento\.totvs\.com|tdn\.totvs\.com)\//, id);
    assert.ok(k.checks && k.checks.length > 0, id);
  }
});

test("mensagens reais de log casam com a regra do artigo", () => {
  const cases: [string, string][] = [
    [line("WARN", "com.totvs.technology.foundation.dataset.DatasetSyncJob", "Ja existe um processo de sincronização deste dataset em execução! DatasetId: dsMovimentaDue"), "dataset-sync-already-running"],
    [line("WARN", "com.datasul.technology.webdesk.dataset.MetaListDatasetBuilder", "Usuário sem permissão para consultar esse dataset."), "dataset-no-permission"],
    [line("ERROR", "com.fluig.permission.PermissionHandler", "Acesso negado: GET-admin/api/v1/users: com.totvs.technology.foundation.common.exception.FDNAccessDeniedException: Acesso negado: GET-admin/api/v1/users"), "api-resource-access-denied"],
    [line("ERROR", "com.totvs.technology.foundation.integration.idp.service.IdentityProviderServiceBean", 'Error authenticateUserAuthToken: {"errorCode":401,"errorMessage":"Not authorized","possibleResponsibleField":"Not authorized"}'), "identity-ws-auth-401"],
    [line("WARN", "com.datasul.technology.webdesk.forms.parser.HTMLFormParser", "Não foi possível renderizar a ficha '/mnt/fluig/forms/3/1000/formulario.html'.: java.nio.file.NoSuchFileException: /mnt/fluig/forms/3/1000/formulario.html/formulario.html"), "form-file-not-found"],
    [line("WARN", "com.datasul.technology.webdesk.workflow.business.WorkflowDelegate", "A customização está usando o método setAutomaticDecision que está depreciado e não deve mais ser utilizado"), "hapi-set-automatic-decision-deprecated"],
  ];
  for (const [log, id] of cases) assert.deepEqual(idsOf(log), [id], id);
});

test("login SAML recusado: as três formas da mensagem", () => {
  const log = [
    line("ERROR", "com.fluig.foundation.api.tools.FDNExceptionMapper", "Não foi possível autenticar via SAML: com.totvs.technology.foundation.integration.idp.exception.FDNIDPLoginException: Não foi possível autenticar via SAML"),
    line("ERROR", "com.totvs.technology.ecm.ws.SecureWebService", "Falha na autenticação: com.totvs.technology.foundation.integration.idp.exception.FDNIDPLoginException: Não foi possível autenticar via SAML"),
    line("ERROR", "com.totvs.technology.ecm.dm.ws.DocumentService", "Falha de login. Não foi possível autenticar via SAML"),
  ].join("\n");
  const acc = createIssueAccumulator();
  for (const e of parseLog(log).events) acc.feed(e);
  assert.deepEqual(acc.result().map((f) => [f.issue.id, f.count]), [["identity-saml-login-failed", 3]]);
  // "UT010031: Login failed" sozinho não é SAML (senha errada também gera): cai na regra genérica de
  // login recusado nos Web Services, não na do Identity.
  assert.deepEqual(idsOf(line("ERROR", "com.totvs.technology.ecm.dm.ws.CardService", "Falha de login. UT010031: Login failed: javax.servlet.ServletException: Falha de login. UT010031: Login failed")), ["soap-ws-login-failed"]);
});

test("personificação negada continua na regra própria, não na de recurso da API", () => {
  const log = line("ERROR", "com.totvs.technology.ecm.workflow.ws.WorkflowEngineService", "Acesso negado: Usuário xxxxxx sem permissão de personificação: com.totvs.technology.foundation.common.exception.FDNAccessDeniedException: Acesso negado: Usuário xxxxxx sem permissão de personificação");
  assert.ok(!idsOf(log).includes("api-resource-access-denied"));
});

test("linhas do JSChronos não contam como erro sem regra", () => {
  assert.equal(isSlowMonitorLine("com.fluig.monitoring.jschronos.JSChronos"), true);
  assert.equal(isSlowMonitorLine("com.totvs.technology.foundation.indexer.solr.SolrIndexer"), false);
});
