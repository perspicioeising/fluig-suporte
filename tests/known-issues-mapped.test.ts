import { test } from "node:test";
import assert from "node:assert/strict";
import { groupText, issueMatches, KNOWN_ISSUES } from "../src/modules/support/known-issues";

/** Regras que casam com o texto (para conferir que cada amostra cai só onde deve). */
const matching = (text: string) => KNOWN_ISSUES.filter((k) => issueMatches(k, text)).map((k) => k.id);

// Mensagens reais dos logs (sem dados de cliente), uma por regra mapeada.
const SAMPLES: [string, string][] = [
  ['java.lang.Exception: TypeError: Cannot call method "trim" of undefined: com.datasul.technology.webdesk.customization.CustomizationException: java.lang.Exception: TypeError: Cannot call method "trim" of undefined', "script-runtime-error"],
  ['JavaException: java.lang.NumberFormatException: For input string: "undefined"', "script-runtime-error"],
  ["Falha na autenticação: javax.servlet.ServletException: UT010031: Login failed", "soap-ws-login-failed"],
  ["null: javax.security.auth.login.FailedLoginException", "login-failed-generic"],
  ["StreamControlWCM failed: java.lang.RuntimeException: java.lang.IllegalStateException: UT010019: Response already commited", "client-connection-closed"],
  ["StreamControlWCM failed: java.io.IOException: Broken pipe", "client-connection-closed"],
  ["Broken pipe: java.io.IOException: Broken pipe", "client-connection-closed"],
  ["Usuário sem permissão para consultar esta solicitação! Verifique se o usuário já participou da solicitação, é o requisitante, responsável ou gestor ou se a mesma já fora movida por outro usuário.: com.fluig.bpm.exception", "request-no-permission"],
  ["Esta tarefa não está mais sob sua responsabilidade!: java.lang.Exception: Esta tarefa não está mais sob sua responsabilidade!", "task-no-longer-assigned"],
  ["JavaException: java.net.UnknownHostException: hm.api.exemplo.com.br", "integration-unknown-host"],
  ["(Thread-19623 (ActiveMQ-client-global-threads)) Error processing message:: com.totvs.technology.foundation.alert.exception.FDNUserDoNotWantToReceiveAlertsException: User do not want to receive alerts.", "user-alerts-disabled"],
  ["RESTEASY003650: No resource method found for GET, return 405 with Allow header: javax.ws.rs.NotAllowedException", "rest-method-not-allowed"],
  ["Failed to update document: : com.datasul.technology.webdesk.exception.ECMException: O formulário possui alterações na estrutura e precisa ter a versão alterada.", "form-structure-needs-version"],
  ['ERRO ds_exemplo: JavaException: javax.xml.ws.soap.SOAPFaultException: Erro de 4GL: ** "sbapi/sbapiV2GestaoFornecedor.p" was not found. (293) (7211)', "datasul-4gl-program-not-found"],
  ["O usuário 00000001 não tem permissão de leitura no arquivo 3478514 e não pode publicar o anexo de workflow como documento", "workflow-attachment-no-permission"],
  ["Error getting file (FileManagerService): File not found", "volume-file-not-found"],
  ["Erro renderizando template freemarker: responsive_menu/WEB-INF/classes/view.ftl", "template-render-error"],
  // Segundo lote.
  ["Falha de login. UT010031: Login failed: com.totvs.technology.foundation.common.exception.FDNUnauthorizedException: Falha de login. UT010031: Login failed", "soap-ws-login-failed"],
  ["Error replication file: File not found", "volume-file-not-found"],
  ["com.totvs.license.exception.LicenseServerException: [LS Error -1] Servidor de Licencas nao esta respondendo.", "license-server-unavailable"],
  ["com.openhtmltopdf.css-parse WARNING:: (https://exemplo/style-guide/css/fluig-style-guide.min.css) box-shadow is an unrecognized CSS property at line 15. Ignoring declaration.", "pdf-css-unsupported"],
  ["A customização createDataset não foi encontrada.: com.datasul.technology.webdesk.customization.NoSuchCustomizationException: A customização createDataset não foi encontrada.", "dataset-createdataset-missing"],
  ["Método createDataset não encontrado.", "dataset-createdataset-missing"],
  ["Erro ao movimentar atividade", "workflow-move-failed"],
  ["Erro ao movimentar atividade inicial", "workflow-move-failed"],
  ["Erro ao salvar dados do formulário: <div class='alert alert-warning' role='alert'><strong>Atenção:</strong> preencha o campo", "form-save-failed"],
  ["(Thread-62923 (ActiveMQ-client-global-threads)) Erro ao atualizar propriedades de cópia controlada: Documento não possui campos para serem atualizados", "controlled-copy-no-fields"],
  ["RESTEASY003210: Could not find resource for full path: https://exemplo/ecm/api/rest/ecm/cardindex/getCustomizationEvents?documentId=383: javax.ws.rs.NotFoundException", "rest-resource-not-found"],
  ["Can't find the object 7 0 (origin offset 1411344)", "pdf-invalid-structure"],
  // Quarto lote (app1-server.log).
  ["[Solicitação: 17739] - Erro ao salvar a decisão do usuário (SaveTask): Error executing process event, Erro ao movimentar a solicitação: ", "workflow-move-failed"],
  ["Error executing process event, Erro ao movimentar a solicitação: A solicitação solicitação não pode se movimenta, pois esta sobre responsabilidade de outro usuário", "task-no-longer-assigned"],
  ["(Thread-113402 (ActiveMQ-client-global-threads)) Error generating Thumbnail: image == null!: java.lang.IllegalArgumentException: image == null!", "thumbnail-generation-failed"],
  ["(Thread-113387 (ActiveMQ-client-global-threads)) Error generating Thumbnail: Bogus input colorspace: javax.imageio.IIOException: Bogus input colorspace", "thumbnail-generation-failed"],
  ["(Thread-113402 (ActiveMQ-client-global-threads)) Error reading image: I/O error reading PNG header!: javax.imageio.IIOException: I/O error reading PNG header!", "thumbnail-generation-failed"],
  ["com.openhtmltopdf.exception WARNING:: IO problem for https://exemplo.fluig.cloudtotvs.com.br:2000/volume/stream/abc", "pdf-resource-fetch-failed"],
  ["Erro ao salvar os anexos: WFLYEJB0228: EJB 3.1 FR 4.3.14.1 concurrent access timeout on wdk/Folder - could not obtain lock within 15000 MILLISECONDS", "ejb-concurrent-lock-timeout"],
  ["[Solicitação: 17924] - Erro na execução da atividade de serviço. - Erro ocorrido: sun.org.mozilla.javascript.internal.EcmaError: TypeError: Cannot read property \"x\" from undefined", "script-runtime-error"],
  ["Expected 'xref' at start of table: com.sun.pdfview.PDFParseException: Expected 'xref' at start of table", "pdf-invalid-structure"],
  ["com.openhtmltopdf.load WARNING:: Unrecognized image format for: https://exemplo/rest/proxyDownload/1/abc", "pdf-resource-fetch-failed"],
  ["Unable to run the dataset script.", "dataset-script-error"],
  // Terceiro lote.
  ['java.lang.NumberFormatException: For input string: "undefined"', "script-runtime-error"],
  ["RealTime is down!", "realtime-down"],
  ["InternalError: Can't find method com.datasul.technology.webdesk.dataset.CustomizedDataset.addRow(object,boolean,boolean,boolean). (dataset#111)", "service-method-not-found"],
  ["Warning: Nashorn engine is planned to be removed from a future JDK release", "java-nashorn-warning"],
  ["JavaException: java.net.NoRouteToHostException: No route to host (Host unreachable)", "integration-no-route"],
  ['ERROR ON CONVERT PARAMETER: java.lang.NumberFormatException: For input string: ""', "request-parameter-empty"],
  ["jdbc/FluigDSRO -- service jboss.naming.context.java.jdbc.FluigDSRO: javax.naming.NameNotFoundException: jdbc/FluigDSRO -- service jboss.naming.context.java.jdbc.FluigDSRO", "datasource-not-available"],
  ["Failed to create session factory: javax.jms.JMSException: Failed to create session factory\nCaused by: ActiveMQNotConnectedException[errorType=NOT_CONNECTED message=AMQ219007: Cannot connect to server(s)]", "messaging-broker-unavailable"],
  ["======================= NAO CONSEGUIU CRIAR FILA DE DEPLOY ==================)", "messaging-broker-unavailable"],
];

test("regras mapeadas dos logs reais: cada mensagem cai na regra certa, e só nela", () => {
  for (const [text, id] of SAMPLES) assert.deepEqual(matching(text), [id], text.slice(0, 80));
});

test("erro em script já reconhecido como evento de processo ou dataset não repete na regra genérica", () => {
  const evento = '[Solicitação: 5706] - Executando evento : intermediateconditional213 ERRO AO EXECUTAR SCRIPT → NOK - TypeError: Cannot call method "trim" of undefined';
  assert.ok(matching(evento).includes("custom-event-error"));
  assert.ok(!matching(evento).includes("script-runtime-error"));
  const dataset = 'Não foi possível executar script do dataset. TypeError: Cannot read property "x" from null';
  assert.ok(!matching(dataset).includes("script-runtime-error"));
});

test("groupText: o padrão é reconhecido pela linha Caused by (mesma base da detecção)", () => {
  const g = { sample: "Erro ao processar requisição", causes: ["java.net.UnknownHostException: servidor.interno"] };
  assert.equal(KNOWN_ISSUES.some((k) => issueMatches(k, g.sample)), false);
  assert.ok(KNOWN_ISSUES.some((k) => issueMatches(k, groupText(g))));
});

test("a mensagem genérica de movimentação só vale sozinha; com a causa, valem as regras específicas", () => {
  assert.ok(!matching("Erro ao movimentar atividade: Usuário sem permissão para consultar esta solicitação!").includes("workflow-move-failed"));
});

test("mensagens que não são erro de conexão encerrada não caem na regra", () => {
  assert.ok(!matching("Connection reset by peer ao consultar o banco").includes("client-connection-closed"));
  assert.ok(!matching("Usuário não encontrado").includes("request-no-permission"));
});
