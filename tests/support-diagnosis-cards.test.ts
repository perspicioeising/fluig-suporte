import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { reportCards } from "@/modules/support/report";
import { compareConfigs, diffLines } from "@/modules/support/config-diff";
import { parseConfig } from "@/modules/support/config-parser";
import { relatesToDatasets } from "@/modules/support/slow-ops";

describe("reportCards", () => {
  test("título, introdução, um cartão por ### (com o arquivo na configuração) e a nota final", () => {
    const md = [
      "# Relatório técnico — Análise Fluig",
      "Gerado em hoje.",
      "\n## Ambiente",
      "- Java: 11",
      "\n## Log analisado",
      "- Arquivo: server.log",
      "\n### Reinícios do servidor",
      "- um",
      "\n### Problemas conhecidos detectados",
      "- dois",
      "\n## Configuração: domain.xml",
      "- Datasource FluigDS",
      "\n### Achados da validação",
      "- pool",
      "\n---",
      "_Credenciais ocultadas._",
    ].join("\n");
    const r = reportCards(md);
    assert.equal(r.title, "Relatório técnico — Análise Fluig");
    assert.equal(r.intro, "Gerado em hoje.");
    assert.deepEqual(
      r.cards.map((c) => c.title),
      ["Ambiente", "Log analisado", "Reinícios do servidor", "Problemas conhecidos detectados", "Configuração: domain.xml", "Achados da validação · domain.xml"],
    );
    assert.equal(r.footer, "Credenciais ocultadas.");
    assert.ok(!r.cards.some((c) => c.body.includes("---")));
  });
});

describe("comparação: contexto e rede", () => {
  const dom = (ds: string, ip: string, port: string) => `<?xml version="1.0"?><domain xmlns="urn:jboss:domain:10.0">
<profiles><profile name="fluig">
<subsystem xmlns="urn:jboss:domain:datasources:5.0"><datasources>
<datasource jndi-name="java:/jdbc/${ds}" pool-name="${ds}">
<connection-url>jdbc:mysql://h/db</connection-url>
<pool><max-pool-size>${ds === "AWS" ? 150 : 15}</max-pool-size></pool>
</datasource>
</datasources></subsystem>
</profile></profiles>
<interfaces><interface name="public"><inet-address value="${ip}"/></interface></interfaces>
<socket-binding-group name="full-sockets"><socket-binding name="https" port="${port}"/></socket-binding-group>
</domain>`;
  test("o trecho diz em qual datasource está em cada arquivo (pool-name, não jndi-name)", () => {
    const hunks = diffLines(dom("db_protheus", "10.0.0.1", "8443"), dom("AWS", "10.0.0.1", "8443"))!;
    const h = hunks.find((x) => x.lines.some((l) => l.text.includes("max-pool-size")))!;
    assert.equal(h.contextA, "datasource db_protheus");
    assert.equal(h.contextB, "datasource AWS");
  });
  test("declaração XML colada na raiz não vira diferença e mantém a numeração", () => {
    const a = `<?xml version="1.0"?><domain>\n<a/>\n</domain>`;
    const b = `<?xml version="1.0"?>\n<domain>\n<a/>\n</domain>`;
    assert.deepEqual(diffLines(a, b), []);
    const c = `<?xml version="1.0"?><domain>\n<b/>\n</domain>`;
    const changed = diffLines(c, b)![0].lines.filter((l) => l.kind === "removida");
    assert.deepEqual(changed.map((l) => l.a), [2]);
  });
  test("por assunto: interface (IP = esperada) e porta diferente", () => {
    const s = compareConfigs(parseConfig(dom("X", "10.0.0.1", "8443"), "domain.xml"), parseConfig(dom("X", "10.0.0.2", "443"), "domain.xml"));
    const rows = s.flatMap((x) => x.rows);
    const iface = rows.find((r) => r.key === "iface:public")!;
    assert.equal(iface.status, "diferente");
    assert.equal(iface.expected, true);
    const port = rows.find((r) => r.key === "port:https")!;
    assert.deepEqual([port.a, port.b, port.expected], ["8443", "443", false]);
  });
});

test("operação lenta ligada a dataset recebe o artigo de datasets avançados", () => {
  assert.equal(relatesToDatasets({ name: "DatasetFactory.getDataset", kind: "consulta" }), true);
  assert.equal(relatesToDatasets({ name: "WorkflowService.x", kind: "processo", datasets: [{}] }), true);
  assert.equal(relatesToDatasets({ name: "SolrIndexer.commit", kind: "outro" }), false);
});
