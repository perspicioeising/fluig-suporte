import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LynnError,
  buildLynnContent,
  friendlyAiError,
  parseRunResponse,
  readLynnConfig,
  runLynnAgent,
  runUrl,
  type LynnConfig,
  type LynnTransport,
} from "../src/modules/assistant/lynn-core";

const ENV = { LYNN_API_KEY: "chave-secreta-123", LYNN_PROJECT: "meu-projeto", LYNN_AGENT_ID: "123456" };

function config(): LynnConfig {
  const r = readLynnConfig(ENV);
  assert.ok(r.ok);
  return r.config;
}

test("LYNN: configuração exige chave, projeto e agente; base padrão da TOTVS", () => {
  const missing = readLynnConfig({});
  assert.equal(missing.ok, false);
  assert.match(!missing.ok ? missing.error : "", /LYNN_API_KEY, LYNN_PROJECT, LYNN_AGENT_ID/);
  assert.equal(config().baseUrl.origin, "https://totvs.studio.lynn.totvs.ai");
  const org = readLynnConfig({ ...ENV, LYNN_BASE_URL: "https://minhaorg.studio.lynn.totvs.ai" });
  assert.ok(org.ok && org.config.baseUrl.host === "minhaorg.studio.lynn.totvs.ai");
});

test("LYNN: recusa base sem https, com caminho ou credenciais, e ids que mexem no caminho", () => {
  assert.equal(readLynnConfig({ ...ENV, LYNN_BASE_URL: "http://totvs.studio.lynn.totvs.ai" }).ok, false);
  assert.equal(readLynnConfig({ ...ENV, LYNN_BASE_URL: "https://x.totvs.ai/outra" }).ok, false);
  assert.equal(readLynnConfig({ ...ENV, LYNN_BASE_URL: "https://u:p@x.totvs.ai" }).ok, false);
  assert.equal(readLynnConfig({ ...ENV, LYNN_AGENT_ID: "../admin" }).ok, false);
  assert.equal(readLynnConfig({ ...ENV, LYNN_PROJECT: "a/b" }).ok, false);
});

test("LYNN: URL de execução do agente conforme a documentação", () => {
  assert.equal(runUrl(config()).href, "https://totvs.studio.lynn.totvs.ai/api/agents/projects/meu-projeto/agents/123456/run");
});

test("LYNN: conteúdo leva instruções, histórico e a mensagem atual em blocos", () => {
  const content = buildLynnContent({
    system: "Seja objetivo.",
    turns: [
      { role: "user", content: "Oi" },
      { role: "assistant", content: "Olá!" },
      { role: "user", content: "Qual o endpoint?" },
    ],
  });
  assert.match(content, /<instrucoes>\nSeja objetivo\.\n<\/instrucoes>/);
  assert.match(content, /<historico>\nUsuário: Oi\n\nAssistente: Olá!\n<\/historico>/);
  assert.match(content, /<mensagem>\nQual o endpoint\?\n<\/mensagem>/);
  // Sem histórico: não cria o bloco.
  assert.doesNotMatch(buildLynnContent({ system: "x", turns: [{ role: "user", content: "y" }] }), /<historico>/);
});

test("LYNN: resposta usa o campo content; vazio ou fora do formato vira erro", () => {
  const ok = parseRunResponse(JSON.stringify({ content: "Resposta do agente", data: { trace_id: "t1", session_id: "s1" }, dta_extras: {} }));
  assert.deepEqual(ok, { text: "Resposta do agente", traceId: "t1" });
  assert.equal(parseRunResponse(JSON.stringify({ content: { a: 1 } })).text, '{\n  "a": 1\n}');
  assert.throws(() => parseRunResponse(JSON.stringify({ content: "  " })), (e) => e instanceof LynnError && e.kind === "empty");
  assert.throws(() => parseRunResponse("<html>"), (e) => e instanceof LynnError && e.kind === "format");
  // Aviso de limite de tokens do nó vem com HTTP 200 no lugar da resposta: vira erro.
  const limit = "A resposta do modelo excedeu o limite de tokens configurado (max_tokens=None). Aumente o limite no nó ou reduza o contexto.";
  assert.throws(() => parseRunResponse(JSON.stringify({ content: limit })), (e) => e instanceof LynnError && e.kind === "token-limit");
  // Uma resposta longa que só menciona max_tokens continua valendo.
  const long = `Explicação sobre max_tokens = 100 em modelos.\n${"texto ".repeat(200)}`;
  assert.equal(parseRunResponse(JSON.stringify({ content: long })).text, long);
});

test("LYNN: envia os cabeçalhos x-dta-* e o corpo documentado", async () => {
  let seen: Parameters<LynnTransport>[0] | null = null;
  const transport: LynnTransport = async (req) => {
    seen = req;
    return { status: 200, body: JSON.stringify({ content: "ok", data: {} }) };
  };
  const res = await runLynnAgent(config(), transport, { content: "Olá", traceId: "trace-1" });
  assert.equal(res.text, "ok");
  assert.ok(seen);
  const req = seen as Parameters<LynnTransport>[0];
  assert.equal(req.headers["x-dta-api-key"], "chave-secreta-123");
  assert.equal(req.headers["x-dta-project"], "meu-projeto");
  assert.equal(req.headers["x-dta-trace-id"], "trace-1");
  assert.equal(req.headers["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(req.body), { content: "Olá", data: {}, dta_extras: {} });
});

test("LYNN: repete uma vez em 503 e traduz os status de erro", async () => {
  let calls = 0;
  const flaky: LynnTransport = async () => {
    calls++;
    return calls === 1 ? { status: 503, body: "" } : { status: 200, body: JSON.stringify({ content: "voltou" }) };
  };
  assert.equal((await runLynnAgent(config(), flaky, { content: "x" })).text, "voltou");
  assert.equal(calls, 2);

  for (const [status, kind] of [[401, "auth"], [403, "forbidden"], [404, "not-found"], [429, "rate-limit"], [422, "rejected"]] as const) {
    await assert.rejects(
      runLynnAgent(config(), async () => ({ status, body: "" }), { content: "x" }),
      (e) => e instanceof LynnError && e.kind === kind,
    );
  }
  await assert.rejects(
    runLynnAgent(config(), async () => {
      throw new Error("ETIMEDOUT");
    }, { content: "x" }),
    (e) => e instanceof LynnError && e.kind === "timeout",
  );
});

test("LYNN: mensagens de erro para o usuário nunca trazem a chave", () => {
  for (const kind of ["auth", "forbidden", "not-found", "rate-limit", "unavailable", "timeout", "network", "empty", "format", "rejected", "token-limit"] as const) {
    const msg = friendlyAiError(new LynnError(kind, null, "chave-secreta-123"));
    assert.ok(msg.length > 10);
    assert.doesNotMatch(msg, /chave-secreta-123/);
  }
  assert.match(friendlyAiError(new LynnError("forbidden", 403, "")), /agent:run/);
});
