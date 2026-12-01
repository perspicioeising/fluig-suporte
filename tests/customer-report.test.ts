import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { analyzeReport } from "../src/modules/monitoring/analysis";
import { buildCustomerReport } from "../src/modules/monitoring/customer-report";

const GB = 1024 ** 3;
const NOW = 1_800_000_000_000;

describe("relatório para o cliente", () => {
  it("disco quase cheio e Solr em falha viram recomendações em linguagem simples", () => {
    const s = analyzeReport(
      { OPERATION_SYSTEM: { "server-hd-space": 100 * GB, "server-hd-space-free": 5 * GB } },
      NOW,
      { monitors: { items: [{ name: "SOLR_SERVER_AVAILABILITY", status: "FAILURE" }] }, health: { ok: true, status: 200, durationMs: 120 } },
    );
    const md = buildCustomerReport(s, "Produção", { kind: "enche", days: 4, growthPerDay: GB });
    assert.match(md, /quase cheio/);
    assert.match(md, /cerca de 4 dias/);
    assert.match(md, /Solr/);
    assert.match(md, /## O que recomendamos\n1\. /);
    assert.doesNotMatch(md, /heap|Old Gen|Metaspace/i);
  });

  it("ambiente saudável não inventa ação", () => {
    const md = buildCustomerReport(analyzeReport({}, NOW, { health: { ok: true, status: 200, durationMs: 80 } }), "QA");
    assert.match(md, /Nenhuma ação necessária agora/);
  });
});
