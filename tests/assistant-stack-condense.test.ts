import { test } from "node:test";
import assert from "node:assert/strict";
import { condenseStackTrace, hasStackFrames } from "../src/modules/assistant/stack-condense";

const jboss = (n: number) =>
  Array.from({ length: n }, (_, i) => `\tat io.undertow.server.handlers.Handler${i}.handleRequest(Handler${i}.java:${i + 10})`);

test("condenseStackTrace: mantém erro, todas as Caused by e frames do Fluig; omite servidor de aplicação", () => {
  const trace = [
    "2026-12-06 10:21:00,100 ERROR [com.fluig.rest] (default task-3) Falha ao desativar usuário",
    "javax.ejb.EJBException: com.totvs.technology.foundation.common.exception.FDNRuntimeException",
    "\tat org.jboss.as.ejb3.tx.CMTTxInterceptor.handleExceptionInOurTx(CMTTxInterceptor.java:166)",
    ...jboss(200),
    "\tat com.fluig.foundation.user.UserServiceBean.deactivate(UserServiceBean.java:412)",
    "\tat sun.reflect.GeneratedMethodAccessor12.invoke(Unknown Source)",
    "Caused by: com.totvs.technology.foundation.common.exception.FDNRuntimeException: Usuários do tipo 'administrador' não podem ser desativados!",
    "\tat com.totvs.technology.foundation.user.UserValidator.validate(UserValidator.java:88)",
    ...jboss(40),
    "\t... 180 more",
  ].join("\n");
  assert.ok(trace.length > 4000);
  const c = condenseStackTrace(trace);
  assert.ok(c.text.length < 4000, `ficou com ${c.text.length}`);
  assert.equal(c.causes, 1);
  assert.match(c.text, /Usuários do tipo 'administrador' não podem ser desativados!/);
  assert.match(c.text, /ERROR \[com\.fluig\.rest\]/);
  assert.match(c.text, /UserServiceBean\.deactivate/);
  assert.match(c.text, /UserValidator\.validate/);
  // o primeiro frame depois do cabeçalho fica (onde a exceção foi lançada)
  assert.match(c.text, /CMTTxInterceptor/);
  assert.doesNotMatch(c.text, /GeneratedMethodAccessor|Handler5\.|180 more/);
  assert.match(c.text, /linhas do servidor de aplicação omitidas/);
  assert.equal(c.removedLines, 200 + 1 + 40 + 1);
});

test("condenseStackTrace: frames de script do cliente (Rhino) ficam", () => {
  const trace = [
    "org.mozilla.javascript.EcmaError: TypeError: Cannot read property \"x\" from null",
    "\tat org.mozilla.javascript.ScriptRuntime.constructError(ScriptRuntime.java:3785)",
    "\tat org.mozilla.javascript.ScriptRuntime.typeError(ScriptRuntime.java:3763)",
    "\tat org.mozilla.javascript.gen.dsMeuDataset_js_1._c_createDataset_1(dsMeuDataset.js:12)",
  ].join("\n");
  const c = condenseStackTrace(trace);
  assert.match(c.text, /dsMeuDataset\.js:12/);
  assert.match(c.text, /constructError/);
  assert.doesNotMatch(c.text, /typeError\(ScriptRuntime/);
});

test("hasStackFrames: texto comum não conta como stack", () => {
  assert.equal(hasStackFrames("Como configurar o SSO?\nat least once"), false);
  assert.equal(hasStackFrames(jboss(5).join("\n")), true);
});

test("condenseStackTrace: se ainda passar do limite, fica só o começo dos frames do produto de cada exceção", () => {
  const fluig = (n: number) => Array.from({ length: n }, (_, i) => `\tat com.fluig.foundation.Interceptor${i}.invoke(Interceptor${i}.java:${i + 1})`);
  const trace = ["javax.ejb.EJBException: falha", ...fluig(150), "Caused by: java.lang.IllegalStateException: causa real", ...fluig(150)].join("\n");
  const solto = condenseStackTrace(trace);
  assert.ok(solto.text.length > 4000);
  const c = condenseStackTrace(trace, 4000);
  assert.ok(c.text.length < 4000, `ficou com ${c.text.length}`);
  assert.match(c.text, /causa real/);
  assert.match(c.text, /Interceptor3\./);
  assert.doesNotMatch(c.text, /Interceptor10\./);
});

test("condenseStackTrace: o mesmo frame do Fluig repetido na exceção fica uma vez só", () => {
  const rep = "\tat com.fluig.multitenancy.module.DataSourceInterceptor.intercept(DataSourceInterceptor.java:118)";
  const trace = ["javax.ejb.EJBException: x", "\tat org.jboss.A.a(A.java:1)", rep, ...jboss(3), rep, ...jboss(3), rep, "Caused by: java.lang.IllegalStateException: y", rep].join("\n");
  const c = condenseStackTrace(trace);
  assert.equal(c.text.split(rep).length - 1, 2, c.text); // uma na exceção, uma na Caused by
});
