import { test } from "node:test";
import assert from "node:assert/strict";
import type { CaseSummary } from "../src/modules/cases/case-search";
import { matchCasesBySignals, normalizedMessages } from "../src/modules/cases/case-search";
import { buildSignalIndex, casesContaining, cleanStoredNorm, createSignalMatcher, distinctSignalNorms, isNoiseTrecho, rankCasesByMatchedSignals, type MatchedSignal } from "../src/modules/cases/signal-match";
import { createLogAggregator } from "../src/modules/support/log-analysis";
import { causedByMessages, citationMatches, matchGroupsToCitations, normalizeLogMessage, type LogCitation } from "../src/modules/support/log-citations";
import type { LogEvent } from "../src/modules/support/log-parser";
import { matchedCaseSignals } from "../src/modules/support/similar-cases-client";

/** Casamento da assinatura inteira (exato). */
const full = (norm: string, equal = true): MatchedSignal => ({ equal, start: 0, length: norm.length });
const one = (msg: string) => { const n = normalizeLogMessage(msg); return new Map([[n, full(n)]]); };
const g = (value: string) => ({ value, evidence: value, commentId: "c1" });
const HIBERNATE = "HHH000104: firstResult/maxResults specified with collection fetch; applying in memory!";
const ADMIN = "javax.persistence.PersistenceException: Usuários do tipo 'administrador' não podem ser desativados! Verifique o papel";
// Caso que TRATA da primeira linha de log (a evidência do problema a cita, como nos tickets reais) ou,
// com central=false, que só tem a linha colada de passagem.
const mk = (id: string, title: string, signals: string[], resolution = `Solução ${id}`, central = true): CaseSummary => ({
  id, kind: "erro", title, problem: { value: "Problema", evidence: central ? `o log mostra ${signals[0] ?? ""}` : "o cliente relatou outra coisa", commentId: "c1" }, cause: null, resolution: g(resolution), answer: null,
  fluigVersion: null, solvedAt: null, group: "Fluig Squad Fundação", confidence: 0.85,
  signals: signals.map((m) => ({ level: "WARN", norm: normalizeLogMessage(m) })),
});
// O aviso do Hibernate colado de passagem em 5 tickets sem relação (ruído); o erro do administrador só em 1.
const cases: CaseSummary[] = [
  ...Array.from({ length: 5 }, (_, i) => mk(`h${i}`, `Caso sem relação ${i}`, [HIBERNATE], undefined, false)),
  mk("adm", "Não desativa usuário administrador", [ADMIN, HIBERNATE]),
];

test("rank: aviso colado de passagem em vários tickets não liga caso; o erro específico liga", () => {
  const onlyGeneric = matchCasesBySignals(normalizedMessages([{ level: "WARN", message: HIBERNATE }]), cases, 30);
  assert.deepEqual(onlyGeneric, []);
  const withCause = matchCasesBySignals(normalizedMessages([{ level: "WARN", message: HIBERNATE }, { level: "CAUSED", message: ADMIN }]), cases, 30);
  assert.equal(withCause.length, 1);
  assert.equal(withCause[0].case.id, "adm");
  assert.equal(withCause[0].signal, normalizeLogMessage(ADMIN));
  assert.equal(buildSignalIndex(cases).find((e) => e.norm === normalizeLogMessage(HIBERNATE))?.cases, 6);
  assert.deepEqual(casesContaining(cases, normalizeLogMessage(HIBERNATE)), { containing: 6, treating: 0 });
});

test("rank: problema RECORRENTE (vários tickets tratam da mesma mensagem) continua ligando", () => {
  const MSG = "ECMFileDocumentException: Arquivo Principal não encontrado ao abrir o documento";
  const topics = ["GED", "aprovação", "revisão", "volume", "cópia", "exclusão"];
  const list = Array.from({ length: 3 }, (_, i) => mk(`r${i}`, `Tema ${i} diferente: ${topics[i]}`, [MSG]));
  const stats = casesContaining(list, normalizeLogMessage(MSG));
  assert.deepEqual(stats, { containing: 3, treating: 3 });
  assert.equal(isNoiseTrecho(stats), false);
  assert.equal(rankCasesByMatchedSignals(list, one(MSG), 30).length, 3);
  // Sintoma genérico: a mesma mensagem ligaria 6 casos diferentes ("Ops, algo deu errado!"): não aponta nenhum.
  const OPS = "Ops, algo deu errado! Aconteceu um erro inesperado. Entre em contato com o administrador da sua empresa";
  const many = Array.from({ length: 6 }, (_, i) => mk(`s${i}`, `Tema ${i} diferente: ${topics[i]}`, [OPS]));
  assert.deepEqual(rankCasesByMatchedSignals(many, one(OPS), 30), []);
  assert.equal(isNoiseTrecho({ containing: 10, treating: 2 }), true, "10 tickets, 2 sobre ela: ruído");
  assert.equal(isNoiseTrecho({ containing: 2, treating: 0 }), false, "poucos tickets: decide a centralidade de cada um");
});

test("distinctSignalNorms (só a tabela de sinais) = assinaturas de buildSignalIndex sobre os casos", () => {
  const rows = cases.flatMap((c) => c.signals.map((s) => ({ case_id: c.id, norm: s.norm })));
  assert.deepEqual(distinctSignalNorms(rows).sort(), buildSignalIndex(cases).map((e) => e.norm).sort());
});

test("rank: o mesmo caso em dois tickets (mesmo título e solução) aparece uma vez", () => {
  const dup = [mk("a", "Erro X ao salvar", [ADMIN], "Remova o papel"), mk("b", "Erro X ao salvar", [ADMIN], "Remova o papel"), mk("c", "Outro caso", [ADMIN], "Outra")];
  const hits = rankCasesByMatchedSignals(dup, one(ADMIN), 30);
  assert.deepEqual(hits.map((h) => h.case.id).sort(), ["a", "c"]);
});

test("rank: linha colada de passagem no ticket (o caso não trata dela) e linha só com a exceção não ligam", () => {
  const TIMEOUT = "java.net.SocketTimeoutException: Read timed out ao consultar o serviço de pedidos do ERP";
  const NPE = "javax.ejb.EJBException: java.lang.NullPointerException";
  const passing: CaseSummary = {
    ...mk("x", "Tema do portal quebrado após atualização", [TIMEOUT]),
    problem: g("O tema do portal ficou desconfigurado após a atualização."),
  };
  const npe = mk("n", "NullPointerException ao iniciar solicitação", [NPE]);
  const list = [passing, npe];
  const matched = new Map([...one(TIMEOUT), ...one(NPE)]);
  assert.deepEqual(rankCasesByMatchedSignals(list, matched, 30), []);
  // O mesmo timeout num caso que trata dele liga.
  const about = mk("t", "Timeout ao consultar o serviço de pedidos do ERP", [TIMEOUT]);
  assert.deepEqual(rankCasesByMatchedSignals([passing, about], matched, 30).map((h) => h.case.id), ["t"]);
});

test("rank: ticket e cópia migrada (títulos quase iguais) aparecem uma vez", () => {
  const a = mk("a", "Fluig apresenta esgotamento de conexões e memória após atualização", [ADMIN], "Ajuste o pool");
  const b = mk("b", "Fluig apresenta erro por esgotamento de conexões e memória após atualização", [ADMIN], "Ajustar o pool de conexões");
  assert.equal(rankCasesByMatchedSignals([a, b], one(ADMIN), 30).length, 1);
});

test("createSignalMatcher: mesmo resultado da comparação completa (igual, contido nos dois sentidos)", () => {
  const norms = [
    "amq212051: invalid concurrent session usage. sessions are not supposed to be used by more than one thread",
    "usuários do tipo <str> não podem ser desativados! verifique o papel administrador",
    "java.net.sockettimeoutexception: read timed out ao chamar o serviço do protheus",
    "falha curta sem palavras",
  ];
  const messages = [
    "javax.persistence.persistenceexception: usuários do tipo <str> não podem ser desativados! verifique o papel administrador",
    "java.net.sockettimeoutexception: read timed out",
    "amq212051: invalid concurrent session usage. sessions are not supposed to be used by more than one thread concurrently",
    "mensagem que não tem nada a ver com nenhuma assinatura",
  ];
  const matcher = createSignalMatcher(norms.map((norm) => ({ norm })));
  for (const m of messages) {
    const fast = matcher.match(m, true).map((h) => h.norm).sort();
    const full = norms.filter((n) => citationMatches(m, n, true)).sort();
    assert.deepEqual(fast, full, m);
  }
});

const ev = (line: number, message: string, detail: string): LogEvent => ({
  timestamp: "2026-12-06T10:42:06.619", epochMs: 1_000 + line, level: "ERROR", category: "org.jboss.as.ejb3.invocation", thread: "default task-21", message, detail, line,
});
const HEAD = "WFLYEJB0034: EJB Invocation failed on component wdk/Colleague for method update: javax.ejb.EJBTransactionRolledbackException";
const DETAIL = `\tat org.jboss.as.ejb3.tx.CMTTxInterceptor.invokeInCallerTx(CMTTxInterceptor.java:203)
Caused by: java.lang.reflect.UndeclaredThrowableException
\tat org.jboss.invocation.InitialInterceptor.processInvocation(InitialInterceptor.java:53)
Caused by: ${ADMIN}
\tat com.datasul.technology.webdesk.foundation.business.ColleagueBO.validate(ColleagueBO.java:581)`;

test("agregador: guarda as linhas Caused by de cada padrão, também ao juntar trechos em paralelo", () => {
  assert.deepEqual(causedByMessages(DETAIL), ["java.lang.reflect.UndeclaredThrowableException", ADMIN]);
  const a = createLogAggregator();
  a.feed(ev(1, HEAD, DETAIL));
  const b = createLogAggregator();
  b.feed(ev(2, HEAD, `Caused by: java.lang.IllegalStateException: outra causa\n${DETAIL}`));
  a.absorb(b.partial());
  const group = a.result().errorGroups[0];
  assert.equal(group.count, 2);
  assert.deepEqual(group.causes, ["java.lang.reflect.UndeclaredThrowableException", ADMIN, "java.lang.IllegalStateException: outra causa"]);
});

test("log x casos e log x documentação: a causa (Caused by) casa mesmo quando a primeira linha é genérica", () => {
  const a = createLogAggregator();
  a.feed(ev(1, HEAD, DETAIL));
  const groups = a.result().errorGroups;
  const matches = matchedCaseSignals(groups, buildSignalIndex(cases).map((e) => e.norm));
  assert.deepEqual(matches.map((m) => m.norm), [normalizeLogMessage(ADMIN)]);
  const cit: LogCitation = { level: "CAUSED", text: ADMIN, norm: normalizeLogMessage(ADMIN), infoOk: false, docs: [{ title: "Artigo", url: "https://tdn.totvs.com/x" }] };
  assert.equal(matchGroupsToCitations(groups, [cit]).get(groups[0].signature)?.[0], cit);
});

test("trecho em comum: mensagem genérica do log contida numa linha longa do ticket não liga o caso", () => {
  const GEN = "UT010019: Response already commited";
  const longLine = (path: string) => `UT005023: Exception handling request to ${path}: java.lang.IllegalStateException: ${GEN}`;
  // O caso "trata" da linha longa (o título cita a mensagem), mas o trecho em comum com o log é genérico:
  // está dentro de linhas de 5 tickets, e só 1 trata dele (os outros o têm colado de passagem).
  const list = [
    mk("farmax", "Aplicativo retorna para a tela inicial: response already commited", [longLine("/portal/p/farmax/home")]),
    ...Array.from({ length: 4 }, (_, i) => mk(`o${i}`, `Outro ${i}`, [longLine(`/portal/p/cliente${i}/home`)], undefined, false)),
  ];
  const logMsg = normalizeLogMessage(GEN);
  assert.deepEqual(casesContaining(list, logMsg), { containing: 5, treating: 1 });
  const matcher = createSignalMatcher(buildSignalIndex(list));
  const matched = new Map<string, MatchedSignal>();
  for (const h of matcher.match(logMsg, true)) matched.set(h.norm, { equal: h.equal, start: h.start, length: h.length });
  assert.ok(matched.size > 0, "a mensagem casa (está contida)");
  for (const [norm, m] of matched) assert.equal(norm.slice(m.start, m.start + m.length), logMsg, "o trecho é a mensagem do log");
  assert.deepEqual(rankCasesByMatchedSignals(list, matched, 30), []);
  // A linha longa inteira (mesmo caminho) é específica: liga o caso.
  const exact = normalizeLogMessage(longLine("/portal/p/farmax/home"));
  assert.deepEqual(rankCasesByMatchedSignals(list, new Map([[exact, full(exact)]]), 30).map((h) => h.case.id), ["farmax"]);
});

test("cleanStoredNorm: tira restos de HTML do ticket (o log não tem) e é idempotente", () => {
  const stored = "não foi possível executar script do dataset.&nbsp";
  assert.equal(cleanStoredNorm(stored), "não foi possível executar script do dataset");
  assert.equal(cleanStoredNorm("io problem for <url> =&gt; java.net.sockettimeoutexception:: connect timed out &nbsp"), "io problem for <url> => java.net.sockettimeoutexception:: connect timed out");
  assert.equal(cleanStoredNorm(cleanStoredNorm(stored)), cleanStoredNorm(stored));
});
