import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, createVerify } from "node:crypto";
import { analysisWeight, jiraKind, labeledDescription, mergeTicketWithIssues, orderJiraComments, templateSections, zendeskIdsOf } from "../src/modules/cases/jira";
import { parseModelJson, toResolvedCase } from "../src/modules/cases/extract";
import { prepareTicket } from "../src/modules/cases/prepare";
import type { SourceTicket, TicketComment } from "../src/modules/cases/types";
import { assertReadOnly, serviceAccountJwt } from "../scripts/cases/bigquery";

const c = (id: string, body: string): TicketComment => ({ id, author: "agente", public: true, createdAt: "2026-12-01T10:00:00Z", body });

const issue = (over: Partial<SourceTicket> = {}): SourceTicket => ({
  system: "jira",
  instance: null,
  id: "FLUIG-1234",
  subject: "Back | Cliente | Fluig – Permissão de Exclusão de Arquivos",
  status: "Concluído",
  type: null,
  group: null,
  tags: [],
  createdAt: "2026-12-01T09:00:00Z",
  solvedAt: "2026-12-05T09:00:00Z",
  fluigVersion: "2.0.1",
  jiraKeys: [],
  knownNames: ["METAL TECNICA BOVENAU"],
  comments: [
    c("d", "Ambiente: Fluig 2.0.1 na nuvem\nPassos para reproduzir: exclua um arquivo com o usuário sem permissão\nEsperado: o botão Excluir não aparece\nObtido: o arquivo é excluído"),
    c("1", "Talvez seja permissão do grupo, verifique se o usuário está no grupo."),
    c("2", "Reprodução: reproduzido em 2.0.1.\nCausa: a permissão de exclusão era herdada da pasta pai.\nSolução: ajustada a herança da pasta e o usuário não exclui mais."),
  ],
  jira: { kind: "apoio", issueType: "Apoio", affectedVersions: ["2.0.1"], fixVersions: [], components: ["Documentos"], zendeskIds: ["18342011"] },
  ...over,
});

test("jiraKind: Apoio, Manutenção, Melhoria e outros", () => {
  assert.equal(jiraKind("Apoio"), "apoio");
  assert.equal(jiraKind("Manutenção"), "manutencao");
  assert.equal(jiraKind("Bug"), "manutencao");
  assert.equal(jiraKind("Melhoria"), "melhoria");
  assert.equal(jiraKind("Épico"), "outro");
});

test("templateSections e labeledDescription: lê o modelo da descrição", () => {
  const s = templateSections(issue().comments[0].body);
  assert.equal(s.ambiente, "Fluig 2.0.1 na nuvem");
  assert.match(s["passos para reproduzir"], /exclua um arquivo/);
  assert.equal(s.obtido, "o arquivo é excluído");
  assert.match(labeledDescription(issue().comments[0].body), /^AMBIENTE: Fluig 2\.0\.1/m);
});

test("analysisWeight e orderJiraComments: a análise com causa e solução vai para o fim", () => {
  assert.ok(analysisWeight(issue().comments[2].body) > 0);
  assert.ok(analysisWeight(issue().comments[1].body) <= 0, "hipótese não pesa");
  assert.equal(orderJiraComments(issue().comments).at(-1)?.id, "2");
});

test("zendeskIdsOf: campo do chamado, link e menção", () => {
  assert.deepEqual(zendeskIdsOf("18342011"), ["18342011"]);
  assert.deepEqual(zendeskIdsOf("ver https://totvssuporte.zendesk.com/agent/tickets/18342011 e ticket #18342999"), ["18342011", "18342999"]);
  assert.deepEqual(zendeskIdsOf("pool-3081-thread"), []);
});

const apoioModel = (commentId: string, evidence: string) =>
  parseModelJson(
    `{"tipo":"erro","titulo":"Usuário sem permissão consegue excluir arquivo","resolvido":true,"escopo":"fluig","causa":{"valor":"A permissão de exclusão era herdada da pasta pai.","evidencia":"a permissão de exclusão era herdada da pasta pai","comentario":"c3","confirmada":true},"solucao":{"valor":"Ajuste a herança de permissões da pasta.","evidencia":"${evidence}","comentario":"${commentId}"}}`,
  );

test("Apoio só no Jira: a solução não vale (fica no Zendesk) e o caso não entra", () => {
  const { prepared, skip } = prepareTicket(issue());
  assert.equal(skip, null);
  assert.ok(prepared && !prepared.comments.some((x) => /METAL TECNICA/.test(x.body)));
  const r = toResolvedCase(apoioModel("c3", "ajustada a herança da pasta e o usuário não exclui mais"), prepared!.ticket, prepared!.comments, prepared!.signals, prepared!.rule.kind);
  assert.equal(r.case, null);
  assert.match(r.skip ?? "", /sem solução explícita.*só aparece no Jira/);
});

test("Apoio com a última resposta do Zendesk: a solução vem do Zendesk e o caso entra", () => {
  const zd: TicketComment = { ...c("z9", "[Zendesk · última resposta] Corrigimos a herança da pasta e o usuário não consegue mais excluir o arquivo."), source: "zendesk" };
  const { prepared } = prepareTicket(issue({ comments: [...issue().comments, zd] }));
  const k = toResolvedCase(apoioModel("c4", "Corrigimos a herança da pasta e o usuário não consegue mais excluir o arquivo"), prepared!.ticket, prepared!.comments, prepared!.signals, prepared!.rule.kind).case!;
  assert.equal(k.origin, "apoio");
  assert.deepEqual(k.fixedIn, []);
  assert.equal(k.source.system, "jira");
  assert.equal(k.scope, "fluig");
  assert.ok(k.cause && k.resolution);
  // Ticket do Zendesk com a issue ligada: texto da issue vem marcado como Jira.
  const ticket: SourceTicket = { ...issue(), system: "zendesk", id: "18342011", jira: undefined, jiraKeys: [], group: "Fluig Squad Documentos", comments: [c("1", "Cliente relata exclusão indevida.")] };
  assert.ok(mergeTicketWithIssues(ticket, [issue()]).comments.slice(1).every((x) => x.source === "jira"));
});

test("Manutenção: versão corrigida vem do Jira; tipo 'outro' fica de fora", () => {
  const m = issue({ jira: { kind: "manutencao", issueType: "Manutenção", affectedVersions: ["1.8.2"], fixVersions: ["2.0.3"], components: [], zendeskIds: [] } });
  const { prepared } = prepareTicket(m);
  assert.equal(prepared?.rule.kind, "erro");
  const k = toResolvedCase(parseModelJson(`{"tipo":"erro","titulo":"Evento beforeDocumentPublisher falha","resolvido":true}`), prepared!.ticket, prepared!.comments, [], "erro").case!;
  assert.deepEqual(k.fixedIn, ["2.0.3"]);
  assert.match(prepareTicket(issue({ jira: { kind: "outro", issueType: "Épico", affectedVersions: [], fixVersions: [], components: [], zendeskIds: [] } })).skip ?? "", /fora da lista/);
});

test("mergeTicketWithIssues: ticket e issue ligada viram um caso só", () => {
  const ticket: SourceTicket = { ...issue(), system: "zendesk", id: "18342011", jira: undefined, jiraKeys: [], group: "Fluig Squad Documentos", comments: [c("1", "Cliente relata exclusão indevida.")] };
  const merged = mergeTicketWithIssues(ticket, [issue()]);
  assert.deepEqual(merged.jiraKeys, ["FLUIG-1234"]);
  assert.equal(merged.comments.length, 4);
  assert.match(merged.comments[1].body, /^\[FLUIG-1234 · Apoio\]/);
  assert.equal(mergeTicketWithIssues(ticket, []), ticket);
});

test("BigQuery: JWT RS256 válido e só consultas de leitura", () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwt = serviceAccountJwt({ client_email: "gsa@x.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }).toString() }, 1_800_000_000);
  const [h, p, s] = jwt.split(".");
  const v = createVerify("RSA-SHA256");
  v.update(`${h}.${p}`);
  assert.ok(v.verify(publicKey, Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64")));
  const claims = JSON.parse(Buffer.from(p, "base64").toString());
  assert.equal(claims.iss, "gsa@x.iam.gserviceaccount.com");
  assert.equal(claims.exp - claims.iat, 3600);
  assert.doesNotThrow(() => assertReadOnly("WITH t AS (select 1) SELECT * FROM t"));
  assert.doesNotThrow(() => assertReadOnly("select 'delete from x' as texto"));
  assert.throws(() => assertReadOnly("DELETE FROM x WHERE 1=1"));
  assert.throws(() => assertReadOnly("select 1; drop table x"));
  assert.throws(() => assertReadOnly("CREATE TABLE x AS SELECT 1"));
});

test("fixMojibake: corrige trecho a trecho, mesmo com travessão ou emoji no texto", async () => {
  const { fixMojibake } = await import("../src/modules/cases/clean");
  assert.equal(fixMojibake("publicaÃ§Ãµes e comentÃ¡rios — ok 😀"), "publicações e comentários — ok 😀");
  assert.equal(fixMojibake("texto já certo: ação"), "texto já certo: ação");
});

test("logSignalsOf: mensagens que só mudam espaço ou contidas em outra contam uma vez", async () => {
  const { logSignalsOf } = await import("../src/modules/cases/signals");
  const body = `Caused by: com.microsoft.sqlserver.jdbc.SQLServerException:The TCP/IP connection to the host 10.0.0.1, port 37000 has failed. Error: "connect timed out."
Caused by: com.microsoft.sqlserver.jdbc.SQLServerException: The TCP/IP connection to the host 10.0.0.2, port 37000 has failed. Error: "connect timed out."`;
  assert.equal(logSignalsOf([c("c1", body)]).length, 1);
});

test("jiraExtra e jiraScopeSkip: campos reais, grupos e projetos internos", async () => {
  const { jiraExtra, jiraScopeSkip } = await import("../src/modules/cases/jira");
  const { CASE_GROUPS } = await import("../src/modules/cases/types");
  const ex = jiraExtra([
    { name: "Ticket", value: "30051742" },
    { name: "Ticket Original (Migração NUX)", value: "3915193" },
    { name: "Grupo Atendimento Ticket", value: "FLUIG SQUAD PROCESSOS" },
    { name: "ID Agente Zendesk", value: "123456789" },
    { name: "Nome Fantasia / Razão Social", value: "ACME LTDA" },
  ]);
  assert.deepEqual(ex.zendeskIds, ["30051742", "3915193"], "ID do agente não entra como ticket");
  assert.equal(ex.instance, "nova");
  assert.deepEqual(ex.names, ["ACME LTDA"]);
  assert.equal(jiraScopeSkip("apoio", ex, [], CASE_GROUPS), null, "grupo comparado sem diferenciar caixa");
  assert.match(jiraScopeSkip("apoio", { ...ex, zendeskIds: [] }, [], CASE_GROUPS) ?? "", /sem ticket/);
  assert.match(jiraScopeSkip("apoio", { ...ex, group: "Outro Grupo" }, [], CASE_GROUPS) ?? "", /fora da lista/);
  assert.match(jiraScopeSkip("apoio", ex, [], CASE_GROUPS, "DFOPS") ?? "", /projeto interno/);
  assert.equal(jiraScopeSkip("manutencao", { ...ex, zendeskIds: [], group: null }, ["fluig 2.0.1"], CASE_GROUPS), null);
  assert.match(jiraScopeSkip("manutencao", { ...ex, zendeskIds: [], group: null }, ["Backlog"], CASE_GROUPS) ?? "", /sem ticket nem versão/);
});

test("Manutenção com correção publicada passa do corte mesmo sem causa explícita", () => {
  const m = issue({ jira: { kind: "manutencao", issueType: "Manutenção", affectedVersions: ["1.8.1"], fixVersions: ["fluig 1.8.2-250603"], components: [], zendeskIds: ["7739416"] } });
  const { prepared } = prepareTicket(m);
  const k = toResolvedCase(
    parseModelJson(`{"tipo":"erro","titulo":"Invalid Date em atividades paralelas","resolvido":true,"escopo":"fluig","solucao":{"valor":"Atualize para a 1.8.2-250603.","evidencia":"ajustada a herança da pasta e o usuário não exclui mais","comentario":"c3"}}`),
    prepared!.ticket,
    prepared!.comments,
    [],
    "erro",
  ).case!;
  assert.ok(k.confidence >= 0.6, String(k.confidence));
});
