import { test } from "node:test";
import assert from "node:assert/strict";
import { looksLikeLargeLog } from "../src/modules/assistant/log-paste";
import { redactSecrets } from "../src/modules/diagnostics/redact";

const line = (i: number) => `2026-12-06 10:21:${String(i).padStart(2, "0")},100 ERROR [com.fluig.X] (default task-${i}) Falha ${i}`;

test("looksLikeLargeLog: uma linha de erro com stack trace não dispara; log grande dispara", () => {
  const erro = [line(1), "java.lang.NullPointerException", "\tat com.x.Y.z(Y.java:10)", "Caused by: java.io.IOException: falha"].join("\n");
  assert.equal(looksLikeLargeLog(erro), false);
  assert.equal(looksLikeLargeLog(Array.from({ length: 8 }, (_, i) => line(i)).join("\n")), true);
  assert.equal(looksLikeLargeLog(Array.from({ length: 60 }, (_, i) => `\tat com.x.Y.m${i}(Y.java:${i})`).join("\n")), true);
  assert.equal(looksLikeLargeLog("Como configurar o SSO no Fluig?"), false);
});

test("Assistente: a pergunta passa pelo redactSecrets (senha e Authorization colados com o log)", () => {
  const colado = `${line(1)}\nAuthorization: Basic dXNlcjpzZW5oYQ==\n<password>minhaSenha123</password>`;
  const r = redactSecrets(colado);
  assert.ok(r.count >= 2, `ocultou ${r.count}`);
  assert.doesNotMatch(r.text, /dXNlcjpzZW5oYQ|minhaSenha123/);
});
