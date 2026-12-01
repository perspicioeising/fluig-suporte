import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { analyzeReport } from "../src/modules/monitoring/analysis";
import { alertCandidates, chatMessage } from "../src/modules/monitoring/alert-rules";

const GB = 1024 ** 3;
const NOW = 1_800_000_000_000;
const withDisk = (usedPct: number) =>
  analyzeReport({ OPERATION_SYSTEM: { "server-hd-space": 100 * GB, "server-hd-space-free": (100 - usedPct) * GB } }, NOW);

describe("regras de notificação", () => {
  it("disco abaixo de 80% não avisa; 85% é média; 95% é alta (sem repetir a média)", () => {
    assert.equal(alertCandidates(withDisk(50), null).filter((a) => a.key.startsWith("disk")).length, 0);
    const mid = alertCandidates(withDisk(85), null).filter((a) => a.key.startsWith("disk-"));
    assert.deepEqual(mid.map((a) => [a.key, a.severity]), [["disk-high", "media"]]);
    const high = alertCandidates(withDisk(95), null).filter((a) => a.key.startsWith("disk-") && a.key !== "disk-projection");
    assert.deepEqual(high.map((a) => a.key), ["disk-critical"]);
  });

  it("projeção de disco em até 7 dias é alta; acima de 15 dias não avisa", () => {
    const s = withDisk(50);
    assert.equal(alertCandidates(s, { kind: "enche", days: 5, growthPerDay: GB }).find((a) => a.key === "disk-projection")?.severity, "alta");
    assert.equal(alertCandidates(s, { kind: "enche", days: 12, growthPerDay: GB }).find((a) => a.key === "disk-projection")?.severity, "media");
    assert.equal(alertCandidates(s, { kind: "enche", days: 40, growthPerDay: GB }).some((a) => a.key === "disk-projection"), false);
  });

  it("Solr em falha avisa; e-mail (impacto baixo) não", () => {
    const s = analyzeReport({}, NOW, {
      monitors: { items: [{ name: "SOLR_SERVER_AVAILABILITY", status: "FAILURE" }, { name: "MAIL_SERVER_AVAILABILITY", status: "FAILURE" }] },
    });
    const keys = alertCandidates(s, null).map((a) => a.key);
    assert.ok(keys.includes("service-SOLR_SERVER_AVAILABILITY"));
    assert.ok(!keys.includes("service-MAIL_SERVER_AVAILABILITY"));
  });

  it("healthCheck fora do ar (alerta alto) vira notificação", () => {
    const s = analyzeReport({}, NOW, { health: { ok: false, status: 503, durationMs: 10 } });
    assert.ok(alertCandidates(s, null).some((a) => a.key === "health-down" && a.severity === "alta"));
  });

  it("mensagem do chat traz ambiente, avisos e link", () => {
    const msg = chatMessage("QA", [{ key: "k", severity: "alta", title: "Disco em 95%", detail: "Libere espaço." }], "https://app/monitoramento?env=1");
    assert.match(msg, /QA/);
    assert.match(msg, /Disco em 95%/);
    assert.match(msg, /https:\/\/app\/monitoramento/);
  });
});

import { googleChatWebhook } from "../src/modules/monitoring/alert-rules";

describe("webhook do Google Chat", () => {
  it("aceita só https://chat.googleapis.com/v1/spaces/...", () => {
    assert.ok(googleChatWebhook("https://chat.googleapis.com/v1/spaces/AAA/messages?key=k&token=t"));
    assert.equal(googleChatWebhook("http://chat.googleapis.com/v1/spaces/AAA/messages"), null);
    assert.equal(googleChatWebhook("https://evil.example/v1/spaces/AAA"), null);
    assert.equal(googleChatWebhook("https://chat.googleapis.com.evil.example/v1/spaces/A"), null);
    assert.equal(googleChatWebhook("https://chat.googleapis.com/v1/other"), null);
    assert.equal(googleChatWebhook(undefined), null);
    assert.equal(googleChatWebhook("lixo"), null);
  });
});
