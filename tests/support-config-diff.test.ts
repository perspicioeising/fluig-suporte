import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { parseConfig } from "@/modules/support/config-parser";
import { compareConfigs, diffLines, diffSummary } from "@/modules/support/config-diff";

const host = (name: string, max: string, ip: string, extra = "") => `<?xml version="1.0"?>
<host xmlns="urn:jboss:domain:10.0">
  <interfaces><interface name="public"><inet-address value="${ip}"/></interface></interfaces>
  <servers><server name="${name}"><jvm name="default">
    <heap max-size="${max}" size="2g"/>
    <jvm-options><option value="-Dfile.encoding=utf8"/>${extra}</jvm-options>
  </jvm></server></servers>
</host>`;

const domain = (ip: string, pool: number, extraDs = "", logger = "") => `<?xml version="1.0"?>
<domain xmlns="urn:jboss:domain:10.0">
  <system-properties>
    <property name="FLUIG_URL" value="http://${ip}:8080"/>
    <property name="FLUIG_WAIT_FULL_DEPLOY" value="false"/>
  </system-properties>
  <profiles><profile name="fluig">
    <subsystem xmlns="urn:jboss:domain:logging:8.0">${logger}<root-logger><level name="INFO"/></root-logger></subsystem>
    <subsystem xmlns="urn:jboss:domain:datasources:5.0"><datasources>
      <datasource pool-name="FluigDS" jndi-name="java:/jdbc/FluigDS">
        <connection-url>jdbc:mysql://db-${pool}.local:3306/fluig_${pool}?useSSL=false</connection-url>
        <pool><min-pool-size>10</min-pool-size><max-pool-size>${pool}</max-pool-size></pool>
        <security><user-name>u${pool}</user-name></security>
      </datasource>
      ${extraDs}
    </datasources></subsystem>
  </profile></profiles>
</domain>`;

const find = (sections: ReturnType<typeof compareConfigs>, key: string) => sections.flatMap((s) => s.rows).find((r) => r.key === key);

describe("compareConfigs", () => {
  test("DEV × PROD: memória diferente, pool diferente, banco como diferença esperada", () => {
    const a = parseConfig(domain("10.0.2.4", 15), "domain.xml");
    const b = parseConfig(domain("10.0.1.7", 150, `<datasource pool-name="AWS" jndi-name="java:/AWS"><connection-url>jdbc:mysql://aws/x</connection-url></datasource>`, `<logger category="io.undertow.request"><level name="FATAL"/></logger>`), "domain.xml");
    const s = compareConfigs(a, b);
    assert.equal(find(s, "ds:FluigDS:pool")?.status, "diferente");
    assert.equal(find(s, "ds:FluigDS:pool")?.expected, false);
    assert.equal(find(s, "ds:FluigDS:host")?.expected, true);
    assert.equal(find(s, "ds:FluigDS:user")?.expected, true);
    assert.equal(find(s, "ds:AWS")?.status, "so-b");
    assert.equal(find(s, "logger:io.undertow.request")?.status, "so-b");
    assert.equal(find(s, "prop:FLUIG_URL")?.expected, true);
    assert.equal(find(s, "prop:FLUIG_WAIT_FULL_DEPLOY")?.status, "igual");
  });

  test("nós do mesmo cluster: só diferenças esperadas", () => {
    const a = parseConfig(host("core", "9g", "10.0.1.7"), "host.xml");
    const b = parseConfig(host("elastic1", "9g", "10.0.1.8"), "host.xml");
    const sum = diffSummary(compareConfigs(a, b));
    assert.equal(sum.different + sum.onlyA + sum.onlyB, 0);
    assert.equal(sum.expected, 2); // nome do servidor e IP da interface public
  });

  test("memória e opções da JVM", () => {
    const a = parseConfig(host("x", "4g", "1.1.1.1"), "host.xml");
    const b = parseConfig(host("x", "9g", "1.1.1.1", `<option value="-Duser.timezone=America/Sao_Paulo"/>`), "host.xml");
    const s = compareConfigs(a, b);
    assert.deepEqual([find(s, "heap-max")?.a, find(s, "heap-max")?.b], ["4g", "9g"]);
    assert.equal(find(s, "opt:-Duser.timezone")?.status, "so-b");
    assert.equal(find(s, "opt:-Dfile.encoding")?.status, "igual");
  });
});

describe("diffLines", () => {
  test("ignora linhas vazias e espaços; marca removida/adicionada com o número original", () => {
    const a = "<a>\n\n  <b>1</b>\n<c/>\n</a>";
    const b = "<a>\r\n<b>2</b>\r\n<c/>\r\n</a>";
    const hunks = diffLines(a, b)!;
    assert.equal(hunks.length, 1);
    const changes = hunks[0].lines.filter((l) => l.kind !== "igual");
    assert.deepEqual(changes, [
      { kind: "removida", a: 3, b: null, text: "<b>1</b>" },
      { kind: "adicionada", a: null, b: 2, text: "<b>2</b>" },
    ]);
  });
  test("arquivos iguais não têm trechos", () => {
    assert.deepEqual(diffLines("<a/>\n<b/>", "<a/>\n\n<b/>"), []);
  });
  test("mudanças distantes viram trechos separados com contexto", () => {
    const base = Array.from({ length: 40 }, (_, i) => `l${i}`);
    const changed = [...base];
    changed[2] = "X";
    changed[35] = "Y";
    const hunks = diffLines(base.join("\n"), changed.join("\n"), 3)!;
    assert.equal(hunks.length, 2);
    assert.ok(hunks[0].lines.some((l) => l.text === "l5")); // contexto depois da 1ª mudança
  });
});
