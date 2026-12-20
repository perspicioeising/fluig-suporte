import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { createIssueAccumulator, KNOWN_ISSUES } from "@/modules/support/known-issues";
import { parseLog } from "@/modules/support/log-parser";

/** Problemas reconhecidos em um trecho de log (ids, na ordem do resultado). */
function idsOf(log: string): string[] {
  const acc = createIssueAccumulator();
  for (const e of parseLog(log).events) if (e.level !== "INFO") acc.feed(e);
  return acc.result().map((f) => f.issue.id);
}

describe("catálogo de problemas conhecidos", () => {
  test("todo item novo tem referência oficial da Central de Atendimento", () => {
    for (const id of ["process-manager-unresolved", "assignment-no-common-users", "ldap-invalid-credentials", "invalid-security-token"]) {
      const issue = KNOWN_ISSUES.find((i) => i.id === id);
      assert.ok(issue, id);
      assert.match(issue.reference ?? "", /^https:\/\/centraldeatendimento\.totvs\.com\//, id);
      assert.ok(issue.kbQuery && issue.checks && issue.checks.length > 0, id);
    }
    assert.equal(new Set(KNOWN_ISSUES.map((i) => i.id)).size, KNOWN_ISSUES.length, "ids únicos");
  });

  test("gestor do processo não resolvido (linhas reais do server.log)", () => {
    const log = [
      "2026-12-11 08:00:00,000 ERROR [com.fluig.ecm.workflow.service.ProcessManagerBean] (default task-1) Não foi possível resolver de forma ágil os gestores dos processos, alterando para a forma lenta",
      "2026-12-11 08:00:00,001 ERROR [com.fluig.ecm.workflow.service.ProcessManagerBean] (default task-1) java.lang.Exception: Não foi possível determinar o gestor do mecanismo Papel: : java.lang.Exception: Não foi possível determinar o gestor do mecanismo Papel:",
    ].join("\n");
    assert.deepEqual(idsOf(log), ["process-manager-unresolved"]);
  });

  test("erro em evento de processo (WorkflowEventFireHelper/WorkflowBO) conta como evento customizado", () => {
    const log = [
      "2026-12-11 08:00:00,000 ERROR [com.datasul.technology.webdesk.workflow.engine.WorkflowEventFireHelper] (default task-2) java.lang.Exception: Erro ao executar o evento beforeTaskSave do processo projeto_nao_faturavel na versão 35, mensagem: java.lang.Exception: Wrapped java.lang.IndexOutOfBoundsException: Index 0 out of bounds for length 0",
      "2026-12-11 08:00:00,001 ERROR [com.datasul.technology.webdesk.workflow.business.WorkflowBO] (default task-2) java.lang.Exception: Erro ao completar a tarefa: Erro ao executar evento do processo, java.lang.Exception: Wrapped java.lang.IndexOutOfBoundsException",
      // Formato que já era reconhecido (Dicionário de Logs).
      "2026-12-11 08:00:00,002 ERROR [com.datasul.technology.webdesk.customization.CustomizationManager] (default task-5199) [Solicitação: 1254613] - Executando evento : afterStateEntry ERRO AO EXECUTAR SCRIPT -> NOK - Wrapped java.lang.NullPointerException",
    ].join("\n");
    const acc = createIssueAccumulator();
    for (const e of parseLog(log).events) acc.feed(e);
    const [finding] = acc.result();
    assert.equal(finding.issue.id, "custom-event-error");
    assert.equal(finding.count, 3);
  });

  test("mecanismos de atribuição sem usuário em comum (exemplo do Dicionário de Logs)", () => {
    const log = "2026-12-11 08:00:00,000 ERROR [com.datasul.technology.webdesk.workflow.engine.WorkflowEngine] (default task-208) [Solicitação: 5765] - Erro ao salvar tarefa: Não existem colaboradores em comum para os mecanismos de atribuição da tarefa e da condição. - Usuário Executor: XXX";
    assert.deepEqual(idsOf(log), ["assignment-no-common-users"]);
  });

  test("LDAP 52e e token inválido (linhas dos artigos oficiais)", () => {
    const ldap = [
      "2023-05-15 10:37:05,575 WARN  [org.jboss.security.auth.spi.AbstractServerLoginModule] (default task-15) javax.naming.AuthenticationException: [LDAP: error code 49 - 80090308: LdapErr: DSID-0C090434, comment: AcceptSecurityContext error, data 52e, v4f7c",
      "2023-05-15 10:37:05,604 ERROR [org.jboss.security.auth.spi.AbstractServerLoginModule] (default task-15) Password Incorrect/Password Required: javax.security.auth.login.FailedLoginException: Password Incorrect/Password Required",
    ].join("\n");
    const acc = createIssueAccumulator();
    for (const e of parseLog(ldap).events) acc.feed(e);
    assert.deepEqual(acc.result().map((f) => [f.issue.id, f.count]), [["ldap-invalid-credentials", 2]]);

    const token = "2026-12-11 08:00:00,000 ERROR [org.jboss.security.auth.spi.AbstractServerLoginModule] (default task-80) Invalid security token provided: javax.security.auth.login.FailedLoginException: Invalid security token provided";
    assert.deepEqual(idsOf(token), ["invalid-security-token"]);
  });

  test("fuso horário: as duas formas da mensagem (login e LDAP)", () => {
    const log = [
      "2025-01-24 08:30:48,632 ERROR [com.totvs.foundation.auth.FoundationDatabaseServerLoginModule] (default task-1) There is no timezone for the user or tenant!",
      "2026-12-11 00:44:34,474 ERROR [com.totvs.foundation.auth.AbstractFoundationLdap] (default task-7680) There is no timezone for user or tenant!",
    ].join("\n");
    const acc = createIssueAccumulator();
    for (const e of parseLog(log).events) acc.feed(e);
    assert.deepEqual(acc.result().map((f) => [f.issue.id, f.count]), [["timezone-server-db-mismatch", 2]]);
  });

  test("não confunde mensagens parecidas", () => {
    const log = [
      // Falha de login genérica, sem os códigos do artigo de LDAP.
      "2026-12-11 08:00:00,000 ERROR [org.jboss.security.auth.spi.AbstractServerLoginModule] (task-1) javax.security.auth.login.FailedLoginException: null",
      "2026-12-11 08:00:00,002 WARN  [com.fluig.Gestao] (task-1) Gestor do processo alterado para fulano",
    ].join("\n");
    assert.deepEqual(idsOf(log), []);
  });
});
