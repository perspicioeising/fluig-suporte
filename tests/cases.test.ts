import { test } from "node:test";
import assert from "node:assert/strict";
import { anonymizeTicketText, cleanComment, htmlToText } from "../src/modules/cases/clean";
import { classifyTicket } from "../src/modules/cases/classify";
import { isGrounded, parseModelJson, renderTicket, toResolvedCase } from "../src/modules/cases/extract";
import { groupBySignature } from "../src/modules/cases/merge";
import { prepareTicket } from "../src/modules/cases/prepare";
import { logSignalsOf } from "../src/modules/cases/signals";
import type { SourceTicket, TicketComment } from "../src/modules/cases/types";
import { normalizeLogMessage } from "../src/modules/support/log-citations";

const STACK = `2026-12-18 10:01:02,345 ERROR [com.fluig.indexer.SolrIndexer] (default task-12) Failed to index document(s): Error from server at http://solr:8983/solr: Error loading class 'solr.extraction.ExtractingRequestHandler'
\tat com.fluig.indexer.SolrIndexer.index(SolrIndexer.java:120)`;

const c = (id: string, author: TicketComment["author"], body: string, pub = true): TicketComment => ({ id, author, public: pub, createdAt: "2026-12-18T10:00:00Z", body });

const ticket = (over: Partial<SourceTicket> = {}): SourceTicket => ({
  system: "zendesk",
  instance: "nova",
  id: "123456",
  subject: "Documentos não aparecem na busca",
  status: "solved",
  type: "incident",
  group: "Fluig Squad Documentos",
  tags: [],
  createdAt: "2026-12-18T09:00:00Z",
  solvedAt: "2026-12-19T12:00:00Z",
  fluigVersion: "1.8.2",
  jiraKeys: [],
  knownNames: ["ACME Indústria", "João Silva"],
  comments: [
    c("1", "cliente", `<p>Bom dia,</p><p>Na ACME Indústria os documentos não aparecem na busca. Segue o log:</p><pre>${STACK}</pre><p>Atenciosamente,</p><p>João Silva<br>(11) 91234-5678</p>`),
    c("2", "agente", "Olá!\nIdentificamos que o módulo de extração do Solr não estava carregado. Ajustamos o solrconfig.xml incluindo a lib de extração e reiniciamos o Solr.\n\nEm 18/12/2026 10:05, João Silva escreveu:\n> segue o log"),
    c("3", "cliente", "Funcionou, os documentos voltaram a aparecer na busca. Obrigado!"),
  ],
  ...over,
});

test("htmlToText e cleanComment: tiram HTML, saudação, assinatura e resposta citada; o log fica", () => {
  const t = cleanComment(ticket().comments[0].body);
  assert.ok(!/<p>|Bom dia|Atenciosamente|91234/.test(t), t);
  assert.match(t, /Error loading class 'solr\.extraction\.ExtractingRequestHandler'/);
  const reply = cleanComment(ticket().comments[1].body);
  assert.ok(!/escreveu|segue o log/.test(reply), reply);
  assert.match(reply, /Ajustamos o solrconfig\.xml/);
  assert.equal(htmlToText("a &amp; b&nbsp;c"), "a &amp; b&nbsp;c", "sem tag, o texto não é tratado como HTML");
});

test("anonymizeTicketText: nomes conhecidos, telefone, e-mail, CNPJ e domínio do cliente", () => {
  const t = anonymizeTicketText("João Silva (joao@acme.com.br, 11 91234-5678) da ACME Indústria, CNPJ 12.345.678/0001-90, em https://fluig.acme.com.br/portal", ["ACME Indústria", "João Silva", "Jo"]);
  assert.ok(!/João|ACME|acme|91234|12\.345/.test(t), t);
  assert.match(t, /<nome>.*<e-mail>.*<telefone>.*<cnpj>.*https:\/\/<servidor>\/portal/);
});

test("logSignalsOf: a assinatura do ticket é a mesma do erro no server.log", () => {
  const signals = logSignalsOf([c("c1", "cliente", STACK)]);
  assert.ok(signals.length >= 1);
  const logNorm = normalizeLogMessage("Failed to index document(s): Error from server at http://outro:8983/solr: Error loading class 'solr.extraction.ExtractingRequestHandler'");
  assert.ok(signals.some((s) => s.norm === logNorm), JSON.stringify(signals));
});

test("classifyTicket: erro com stack trace; dúvida de como fazer; indefinido no meio", () => {
  assert.equal(classifyTicket(ticket()).kind, "erro");
  const duvida = classifyTicket({ type: "question", tags: [], subject: "Como faço para configurar o SMTP?", comments: [c("1", "cliente", "Gostaria de saber como configurar o envio de e-mails.")] });
  assert.equal(duvida.kind, "duvida");
  assert.equal(classifyTicket({ type: null, tags: [], subject: "Ajuste no portal", comments: [c("1", "cliente", "Preciso de ajuda com o portal.")] }).kind, "indefinido");
});

test("prepareTicket: filtra grupo e status; numera os comentários; anonimiza", () => {
  assert.equal(prepareTicket(ticket({ group: "Outro grupo" })).skip, "grupo fora da lista");
  assert.equal(prepareTicket(ticket({ status: "open" })).skip, "status open");
  const { prepared } = prepareTicket(ticket());
  assert.ok(prepared);
  assert.deepEqual(prepared.comments.map((x) => x.id), ["c1", "c2", "c3"]);
  assert.ok(!prepared.comments.some((x) => /ACME|João/.test(x.body)));
  assert.equal(prepared.rule.kind, "erro");
  assert.ok(prepared.signals.length >= 1);
  const rendered = renderTicket(prepared.ticket, prepared.comments);
  assert.match(rendered, /^<ticket>[\s\S]*\[c2\] AGENTE[\s\S]*<\/ticket>$/);
});

test("toResolvedCase: só fica o que tem trecho literal no ticket; hipótese não vira causa", () => {
  const { prepared } = prepareTicket(ticket());
  assert.ok(prepared);
  const model = `\`\`\`json
{"tipo":"erro","titulo":"Solr não indexa: módulo de extração não carregado","resolvido":true,"versao_fluig":"1.8.2","escopo":"fluig","escopo_motivo":"Indexação do Fluig.",
 "problema":{"valor":"Documentos não aparecem na busca.","evidencia":"os documentos não aparecem na busca","comentario":"c1"},
 "causa":{"valor":"O módulo de extração do Solr não estava carregado.","evidencia":"o módulo de extração do Solr não estava carregado","comentario":"c2","confirmada":true},
 "solucao":{"valor":"Inclua a lib de extração no solrconfig.xml e reinicie o Solr.","evidencia":"Ajustamos o solrconfig.xml incluindo a lib de extração e reiniciamos o Solr","comentario":"c2"},
 "resposta":null}
\`\`\``;
  const { case: k, errors } = toResolvedCase(parseModelJson(model), prepared.ticket, prepared.comments, prepared.signals, prepared.rule.kind);
  assert.deepEqual(errors, []);
  assert.ok(k);
  assert.equal(k.kind, "erro");
  assert.ok(k.cause && k.resolution && k.problem);
  assert.equal(k.confidence, 1);

  // Trecho inventado é descartado; causa como hipótese não conta.
  const bad = parseModelJson(
    `{"tipo":"erro","titulo":"Caso de teste","resolvido":true,"causa":{"valor":"Falta de memória","evidencia":"o servidor estava sem memória","comentario":"c2","confirmada":true},"solucao":{"valor":"Reinicie","evidencia":"Ajustamos o solrconfig.xml incluindo a lib de extração","comentario":"c9"}}`,
  );
  const r2 = toResolvedCase(bad, prepared.ticket, prepared.comments, prepared.signals, prepared.rule.kind).case!;
  assert.equal(r2.cause, null);
  assert.ok(r2.notes.some((n) => /causa descartado/.test(n)));
  assert.equal(r2.resolution?.commentId, "c2", "id errado é corrigido quando o trecho existe em outro comentário");
  const hyp = parseModelJson(`{"tipo":"erro","titulo":"Caso de teste","resolvido":true,"causa":{"valor":"Módulo","evidencia":"o módulo de extração do Solr não estava carregado","comentario":"c2","confirmada":false}}`);
  const r3 = toResolvedCase(hyp, prepared.ticket, prepared.comments, prepared.signals, prepared.rule.kind);
  assert.equal(r3.case, null, "sem solução explícita o caso não entra");
  assert.match(r3.skip ?? "", /sem solução explícita.*hipótese/);
  assert.equal(toResolvedCase({ tipo: "x" }, prepared.ticket, prepared.comments, [], "erro").case, null);
});

test("toResolvedCase: escopo fora do Fluig não entra; indício de ferramenta interna põe em dúvida", () => {
  const { prepared } = prepareTicket(ticket());
  assert.ok(prepared);
  const sol = `"solucao":{"valor":"Inclua a lib de extração.","evidencia":"Ajustamos o solrconfig.xml incluindo a lib de extração e reiniciamos o Solr","comentario":"c2"}`;
  const fora = toResolvedCase(parseModelJson(`{"tipo":"erro","titulo":"Restauração de base","resolvido":true,"escopo":"fora","escopo_motivo":"Erro ao restaurar o banco no Bamboo.",${sol}}`), prepared.ticket, prepared.comments, prepared.signals, "erro");
  assert.equal(fora.case, null);
  assert.match(fora.skip ?? "", /^fora do Fluig: Erro ao restaurar o banco/);
  // A IA diz "fluig", mas o ticket fala de Bamboo: fica indefinido e perde confiança.
  const bamboo = prepareTicket(ticket({ subject: "Falha no plano do Bamboo ao restaurar a base" })).prepared!;
  const k = toResolvedCase(parseModelJson(`{"tipo":"erro","titulo":"Caso","resolvido":true,"escopo":"fluig",${sol}}`), bamboo.ticket, bamboo.comments, bamboo.signals, "erro").case!;
  assert.equal(k.scope, "indefinido");
  assert.ok(k.notes.some((n) => /escopo em dúvida.*bamboo/.test(n)), k.notes.join("; "));
  // Escopo inválido vira indefinido (não quebra a validação).
  const inv = toResolvedCase(parseModelJson(`{"tipo":"erro","titulo":"Caso","resolvido":true,"escopo":"talvez",${sol}}`), prepared.ticket, prepared.comments, prepared.signals, "erro").case!;
  assert.equal(inv.scope, "indefinido");
  // Dúvida sem resposta explícita não entra.
  const duv = toResolvedCase(parseModelJson(`{"tipo":"duvida","titulo":"Como configurar","resolvido":true,"escopo":"fluig"}`), prepared.ticket, prepared.comments, [], "indefinido");
  assert.match(duv.skip ?? "", /sem resposta explícita/);
});

test("isGrounded: ignora acento, caixa e pontuação; recusa trecho curto", () => {
  const cs = [c("c1", "agente", "Reiniciamos o serviço do Solr, e a indexação voltou.")];
  assert.ok(isGrounded("reiniciamos o servico do solr e a indexacao voltou", "c1", cs).ok);
  assert.ok(!isGrounded("reinicie", "c1", cs).ok);
});

test("groupBySignature: o mesmo erro em vários tickets vira um grupo, causa mais vista primeiro", () => {
  const { prepared } = prepareTicket(ticket());
  const base = toResolvedCase(
    parseModelJson(
      `{"tipo":"erro","titulo":"Solr","resolvido":true,"causa":{"valor":"Módulo de extração não carregado","evidencia":"o módulo de extração do Solr não estava carregado","comentario":"c2","confirmada":true},"solucao":{"valor":"Inclua a lib de extração.","evidencia":"Ajustamos o solrconfig.xml incluindo a lib de extração","comentario":"c2"}}`,
    ),
    prepared!.ticket,
    prepared!.comments,
    prepared!.signals,
    "erro",
  ).case!;
  const groups = groupBySignature([base, { ...base, source: { ...base.source, id: "999" } }]);
  assert.equal(groups[0].cases.length, 2);
  assert.equal(groups[0].causes[0].count, 2);
});

test("zendeskAuthor: agente e admin respondem pela equipe; end-user é o cliente", async () => {
  const { zendeskAuthor } = await import("../scripts/cases/zendesk");
  assert.equal(zendeskAuthor("agent"), "agente");
  assert.equal(zendeskAuthor("admin"), "agente");
  assert.equal(zendeskAuthor("end-user"), "cliente");
  assert.equal(zendeskAuthor(null), "desconhecido");
});

test("prepareTicket (Zendesk): só os grupos escolhidos; Painel Administrativo fica de fora", async () => {
  const { ZENDESK_CASE_GROUPS } = await import("../src/modules/cases/types");
  assert.ok(ZENDESK_CASE_GROUPS.includes("Fluig Squad Identidade"));
  assert.ok(!(ZENDESK_CASE_GROUPS as readonly string[]).includes("Fluig Squad Painel Administrativo"));
  assert.equal(prepareTicket(ticket({ group: "Fluig Squad Painel Administrativo" })).skip, "grupo fora da lista");
  assert.equal(prepareTicket(ticket({ group: "AGT CLOUD FLUIG STD" })).skip, "grupo fora da lista");
});

test("relevanceSkip: só entra o que serve ao Fluig Hubble (diagnóstico ou orientação do Fluig)", async () => {
  const { relevanceSkip } = await import("../src/modules/cases/relevance");
  const g = (value: string) => ({ value, evidence: value, commentId: "c1" });
  const base = {
    kind: "erro" as const, title: "Caso", problem: g("falha"), cause: g("causa"), resolution: g("ajuste"), answer: null,
    fluigVersion: null, scope: "fluig" as const, usefulness: "diagnostico" as const, signals: [], confidence: 0.85, notes: [],
    origin: "ticket" as const, fixedIn: [], source: { system: "zendesk" as const, instance: null, id: "1", group: "Prime Fluig", solvedAt: null, jiraKeys: [] },
  };
  assert.equal(relevanceSkip(base), null);
  assert.match(relevanceSkip({ ...base, scope: "indefinido" }) ?? "", /escopo/);
  assert.match(relevanceSkip({ ...base, usefulness: "operacional" }) ?? "", /operacional/);
  assert.match(relevanceSkip({ ...base, confidence: 0.5 }) ?? "", /confiança/);
  assert.equal(relevanceSkip({ ...base, kind: "duvida", resolution: null, answer: g("configure em X"), usefulness: "orientacao" }), null, "dúvida com resposta técnica entra");
  assert.match(relevanceSkip({ ...base, kind: "duvida", answer: null }) ?? "", /sem resposta/);
});

test("anonymizeTicketText: número de ambiente do Cloud vira <id>", async () => {
  const { anonymizeTicketText } = await import("../src/modules/cases/clean");
  assert.equal(anonymizeTicketText("Renomear ambiente 154254 - De PRODUÇÃO"), "Renomear ambiente <id> - De PRODUÇÃO");
  assert.equal(anonymizeTicketText("tenant: 98765 e versão 1.8.2"), "tenant: <id> e versão 1.8.2");
});

test("anonymizeTicketText: e-mail colado, número pontuado e nome em saudação/despedida", async () => {
  const { anonymizeTicketText } = await import("../src/modules/cases/clean");
  assert.equal(anonymizeTicketText("texto___joao.silva@acme.com.br seguinte"), "<e-mail> seguinte");
  assert.equal(anonymizeTicketText("IE no site do Sintegra: 250.146.270.112, conforme"), "IE no site do Sintegra: <número>, conforme");
  assert.equal(anonymizeTicketText("Versão 1.8.2-241217 instalada"), "Versão 1.8.2-241217 instalada");
  assert.equal(anonymizeTicketText("Olá, Bárbara, tudo certo?"), "Olá, <nome>, tudo certo?");
  assert.equal(anonymizeTicketText("Bom dia Lucas dos Santos, segue"), "Bom dia <nome>, segue");
  assert.equal(anonymizeTicketText("Problema resolvido.\nBárbara, boa tarde!"), "Problema resolvido.\n<nome>, boa tarde!");
  assert.equal(anonymizeTicketText("Att,\nMaria Souza"), "Att,\n<nome>");
  assert.equal(anonymizeTicketText("Reinicie o Solr e valide."), "Reinicie o Solr e valide.");
});

test("isGrounded: junta de trechos de comentários diferentes vale só se cada parte for literal", async () => {
  const { isGrounded } = await import("../src/modules/cases/extract");
  const cs = [
    { id: "c1", author: "cliente" as const, public: true, createdAt: "", body: "As solicitações ficaram paradas na etapa de integração." },
    { id: "c2", author: "agente" as const, public: true, createdAt: "", body: "Preparamos um script que encerra as cópias extras das tarefas." },
  ];
  const junta = "As solicitações ficaram paradas na etapa de integração.\n\nPreparamos um script que encerra as cópias extras das tarefas.";
  assert.deepEqual(isGrounded(junta, "c1 e c2", cs), { ok: true, commentId: "c1" });
  assert.equal(isGrounded("As solicitações ficaram paradas.\n\nRodamos um script novo que resolveu tudo.", "c1, c2", cs).ok, false, "parte inventada derruba a evidência");
  assert.deepEqual(isGrounded("Preparamos um script que encerra as cópias extras", "c9", cs), { ok: true, commentId: "c2" }, "id errado: acha no comentário certo");
});

test("anonimização: prefixo do assunto, metadados de ticket migrado e nomes comuns", async () => {
  const { anonymizeTicketText, cleanComment, cleanSubject } = await import("../src/modules/cases/clean");
  assert.equal(cleanSubject("[ONCOCLINICAS - 300-57952 - 5230851] - Erro para integrar"), "Erro para integrar");
  assert.equal(cleanComment("--- Original Ticket Metadata ---\nOriginal Requester Name: Fulana Tal\nOriginal Organization: ACME\nO erro continua."), "O erro continua.");
  assert.equal(anonymizeTicketText("Rodrigo conforme informei, o chamado foi finalizado."), "<nome> conforme informei, o chamado foi finalizado.");
  assert.equal(anonymizeTicketText("Falei com Maria Souza ontem."), "Falei com <nome> ontem.");
  assert.equal(anonymizeTicketText("Fuso America/Sao_Paulo e servidor em São Paulo."), "Fuso America/Sao_Paulo e servidor em São Paulo.");
  assert.equal(anonymizeTicketText("Reinicie o Fluig e o Solr."), "Reinicie o Fluig e o Solr.");
});

test("isGrounded: <nome> na evidência vale pelo nome do comentário", async () => {
  const { isGrounded } = await import("../src/modules/cases/extract");
  const cs = [{ id: "c1", author: "agente" as const, public: true, createdAt: "", body: "Rodrigo, reinstalamos o serviço ECMDocumentService e a integração voltou." }];
  assert.equal(isGrounded("<nome>, reinstalamos o serviço ECMDocumentService e a integração voltou.", "c1", cs).ok, true);
  assert.equal(isGrounded("<nome> <nome>", "c1", cs).ok, false, "só marcador não é evidência");
});

test("zendeskTicketUrl: só ticket da instância atual (período migrado) vira link", async () => {
  const { zendeskTicketUrl, safeZendeskUrl } = await import("../src/modules/cases/zendesk-link");
  assert.equal(zendeskTicketUrl("7929780", "2026-11-03T10:00:00"), "https://totvsgestao.zendesk.com/agent/tickets/7929780");
  assert.equal(zendeskTicketUrl("3486779", "2023-05-10T10:00:00"), null, "anterior à migração: sem link");
  assert.equal(zendeskTicketUrl("12a", "2026-01-01"), null);
  assert.equal(safeZendeskUrl("https://evil.example.com/agent/tickets/1"), null);
  assert.equal(safeZendeskUrl("https://totvsgestao.zendesk.com/agent/tickets/7929780"), "https://totvsgestao.zendesk.com/agent/tickets/7929780");
});

test("stripTicketMetadata: bloco da migração sai em linhas, com marcador ou numa linha só", async () => {
  const { stripTicketMetadata, anonymizeTicketText } = await import("../src/modules/cases/clean");
  const linhas = "--- Original Ticket Metadata ---\n\n• Original Requester Name: EDIMUNDO AZEVEDO DA SILVA JUNIOR\n• Original Agent Name: Caliane Zschornack\n• Source Group: Fluig Squad Identidade\n• Original Organization: FUNDACAO CARLOS CHAGAS - T29372";
  assert.equal(stripTicketMetadata(linhas), "");
  const umaLinha = "--- Original Ticket Metadata --- Original Requester Name: FULANO Original Agent Name: Beltrano Source Group: X Original Organization: ACME";
  assert.equal(stripTicketMetadata(umaLinha), "");
  assert.equal(anonymizeTicketText(`O erro continua.\n${linhas}`), "O erro continua.");
  assert.doesNotMatch(anonymizeTicketText(linhas), /EDIMUNDO|Zschornack|CHAGAS/);
});

test("toResolvedCase: resposta malformada da IA é tolerada pelo lado conservador", () => {
  const { prepared } = prepareTicket(ticket());
  assert.ok(prepared);
  const sol = `"solucao":{"valor":"Inclua a lib de extração.","evidencia":"Ajustamos o solrconfig.xml incluindo a lib de extração e reiniciamos o Solr","comentario":"c2"}`;
  const r = toResolvedCase(
    parseModelJson(`{"tipo":"erro","titulo":"Caso","resolvido":null,"versao_fluig":"${"x".repeat(60)}","causa":{"valor":null,"evidencia":null,"comentario":"c2"},${sol}}`),
    prepared.ticket, prepared.comments, prepared.signals, "erro",
  );
  assert.deepEqual(r.errors, []);
  assert.ok(r.case);
  assert.equal(r.case.cause, null);
  assert.ok(r.case.notes.some((n) => /não mostra que foi resolvido/.test(n)), "resolvido nulo vale como não resolvido");
  const semConf = toResolvedCase(
    parseModelJson(`{"tipo":"erro","titulo":"Caso","resolvido":true,"causa":{"valor":"Módulo","evidencia":"o módulo de extração do Solr não estava carregado","comentario":"c2"},${sol}}`),
    prepared.ticket, prepared.comments, prepared.signals, "erro",
  ).case!;
  assert.equal(semConf.cause, null, "causa sem 'confirmada' vale como hipótese");
});
