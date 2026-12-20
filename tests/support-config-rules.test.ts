import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { parseConfig } from "@/modules/support/config-parser";
import { validateConfig, validateConfigSet } from "@/modules/support/config-validation";

const ids = (xml: string, name = "standalone.xml") => validateConfig(parseConfig(xml, name)).map((i) => i.id);

const server = (inner: string) => `<?xml version="1.0"?><server xmlns="urn:jboss:domain:10.0"><profile>${inner}</profile></server>`;
const ds = (name: string, url: string, max = 300, extra = "") => `
  <datasource jndi-name="java:/jdbc/${name}" pool-name="${name}" enabled="true">
    <connection-url>${url}</connection-url><driver>mysqlDriver</driver>
    <pool><min-pool-size>10</min-pool-size><max-pool-size>${max}</max-pool-size></pool>
    <security><user-name>fluig</user-name>${extra}</security>
    <validation><valid-connection-checker class-name="x"/></validation>
  </datasource>`;
const datasources = (body: string) => `<subsystem xmlns="urn:jboss:domain:datasources:5.0"><datasources>${body}</datasources></subsystem>`;
const undertow = (listeners: string) => `<subsystem xmlns="urn:jboss:domain:undertow:10.0"><server name="default-server">${listeners}</server></subsystem>`;

describe("regras: banco de dados", () => {
  test("pool da plataforma abaixo de 300 vira um achado só", () => {
    const issues = validateConfig(parseConfig(server(datasources(ds("FluigDS", "jdbc:mysql://h/db", 20) + ds("FluigDSRO", "jdbc:mysql://h/db", 15))), "standalone.xml"));
    const pool = issues.filter((i) => i.id === "ds-small-pool");
    assert.equal(pool.length, 1);
    assert.match(pool[0].current ?? "", /FluigDS 20 · FluigDSRO 15/);
  });
  test("sem achado de pool quando já está em 300", () => {
    assert.ok(!ids(server(datasources(ds("FluigDS", "jdbc:mysql://h/db")))).includes("ds-small-pool"));
  });
  test("useSSL=false em vários datasources agrupa e MySQL sem allowPublicKeyRetrieval", () => {
    const list = ids(server(datasources(ds("FluigDS", "jdbc:mysql://h/db?useSSL=false") + ds("AppDS", "jdbc:mysql://h/db?useSSL=false"))));
    assert.equal(list.filter((i) => i.startsWith("ds-nossl-")).length, 1);
    assert.ok(list.includes("ds-mysql-pkr"));
    assert.ok(!ids(server(datasources(ds("FluigDS", "jdbc:mysql://h/db?useSSL=false&allowPublicKeyRetrieval=true")))).includes("ds-mysql-pkr"));
  });
  test("useSSL malformado é crítico", () => {
    const issues = validateConfig(parseConfig(server(datasources(ds("FluigDS", "jdbc:mysql://h/db?useSSL=false?}"))), "standalone.xml"));
    assert.equal(issues.find((i) => i.id.startsWith("ds-ssl-malformed-"))?.severity, "alta");
  });
  test("senha em texto e falta de validação", () => {
    const noValidation = `<datasource pool-name="X" jndi-name="java:/X"><connection-url>jdbc:mysql://h/db</connection-url><security><user-name>u</user-name><password>***</password></security></datasource>`;
    const list = ids(server(datasources(noValidation)));
    assert.ok(list.includes("ds-plain-password"));
    assert.ok(list.includes("ds-no-validation"));
    assert.ok(!ids(server(datasources(ds("FluigDS", "jdbc:mysql://h/db", 300, "<security-domain>enc</security-domain>")))).includes("ds-plain-password"));
  });
});

describe("regras: HTTPS", () => {
  test("só TLSv1.3 é crítico; com TLSv1.2 não", () => {
    const only13 = validateConfig(parseConfig(server(undertow(`<http-listener name="default" max-post-size="1073741824"/><https-listener name="https" max-post-size="1073741824" enabled-protocols="TLSv1.3"/>`)), "standalone.xml"));
    assert.equal(only13.find((i) => i.id.startsWith("https-tls13-only"))?.severity, "alta");
    const both = ids(server(undertow(`<https-listener name="https" max-post-size="1" enabled-protocols="TLSv1.2,TLSv1.3"/>`)));
    assert.ok(!both.some((i) => i.startsWith("https-tls13-only")));
  });
  test("https-listener sem max-post-size e protocolos antigos", () => {
    const list = ids(server(undertow(`<http-listener name="default" max-post-size="1073741824"/><https-listener name="https" enabled-protocols="TLSv1,TLSv1.2"/>`)));
    assert.ok(list.some((i) => i.startsWith("https-no-max-post")));
    assert.ok(list.some((i) => i.startsWith("https-old-protocols")));
  });
  test("limites de upload diferentes entre http e https", () => {
    const list = ids(server(undertow(`<http-listener name="default" max-post-size="2147483648"/><https-listener name="https" max-post-size="1073741824"/>`)));
    assert.ok(list.some((i) => i.startsWith("https-post-size-diff")));
  });
});

describe("regras: filas, rede e logs", () => {
  const ejb = `<subsystem xmlns="urn:jboss:domain:ejb3:6.0"><pools><bean-instance-pools>
    <strict-max-pool max-pool-size="30" name="slsb-strict-max-pool"/>
    <strict-max-pool max-pool-size="60" name="mdb-strict-multi-pool"/>
  </bean-instance-pools></pools></subsystem>`;
  test("filas EJB abaixo da sugestão listam só as baixas", () => {
    const issue = validateConfig(parseConfig(server(ejb), "standalone.xml")).find((i) => i.id === "ejb-pools-low");
    assert.equal(issue?.current, "slsb 30");
  });
  test("wsdl-host com IP fixo e listener sem proxy-address-forwarding", () => {
    const list = ids(server(`<subsystem xmlns="urn:jboss:domain:webservices:2.0"><wsdl-host>10.0.0.5</wsdl-host></subsystem>` + undertow(`<http-listener name="default" max-post-size="1"/>`)));
    assert.ok(list.includes("wsdl-host-fixed-ip"));
    assert.ok(list.includes("http-no-proxy-forwarding"));
  });
  test("tempo de transação fora do padrão", () => {
    const issues = validateConfig(parseConfig(server(`<subsystem xmlns="urn:jboss:domain:transactions:5.0"><coordinator-environment default-timeout="3600"/></subsystem>`), "standalone.xml"));
    assert.equal(issues.find((i) => i.id === "tx-timeout-changed")?.severity, "media");
  });
  test("server.log diário, rotação pequena e DEBUG", () => {
    const logging = `<subsystem xmlns="urn:jboss:domain:logging:8.0">
      <periodic-rotating-file-handler name="FILE"><level name="DEBUG"/><suffix value=".yyyy-MM-dd"/></periodic-rotating-file-handler>
      <size-rotating-file-handler name="OUTRO"><rotate-size value="1024k"/><max-backup-index value="5"/></size-rotating-file-handler>
    </subsystem>`;
    const list = ids(server(logging));
    assert.ok(list.includes("log-daily-rotation"));
    assert.ok(list.some((i) => i.startsWith("log-size-too-small")));
    assert.ok(list.includes("log-debug-on"));
  });
});

describe("regras: memória e JVM (host.xml / standalone.conf)", () => {
  const host = (heap: string, options: string) =>
    `<?xml version="1.0"?><host xmlns="urn:jboss:domain:10.0"><servers><server name="fluig1"><jvm name="default">${heap}<jvm-options>${options}</jvm-options></jvm></server></servers></host>`;
  test("heap baixo, metaspace baixo, debug ativo e sem utf8", () => {
    const list = ids(host(`<heap max-size="3g" size="2g"/>`, `<option value="-XX:MaxMetaspaceSize=1024m"/><option value="-Xdebug"/>`), "host.xml");
    for (const id of ["heap-low", "metaspace-low", "jvm-debug-on", "jvm-no-utf8"]) assert.ok(list.includes(id), id);
    assert.ok(!list.includes("heap-initial-changed"));
  });
  test("acima de 12g, memória inicial alterada e SNI desligado", () => {
    const list = ids(host(`<heap max-size="16g" size="8g"/>`, `<option value="-Dfile.encoding=utf8"/><option value="-Djsse.enableSNIExtension=false"/>`), "host.xml");
    for (const id of ["heap-above-12g", "heap-initial-changed", "jvm-sni-off"]) assert.ok(list.includes(id), id);
  });
  test("standalone.conf usa as mesmas regras", () => {
    const list = ids(`JAVA_OPTS="-Xms2g -Xmx12g -XX:MaxMetaspaceSize=2g -Dfile.encoding=utf8"`, "standalone.conf");
    assert.deepEqual(list.filter((i) => i.startsWith("heap") || i.startsWith("metaspace") || i.startsWith("jvm-")), []);
  });
});

describe("regras entre arquivos", () => {
  const p = (xml: string, name: string) => ({ fileName: name, parsed: parseConfig(xml, name) });
  test("par domain/host incompleto e mistura de versões", () => {
    const domain = p(`<?xml version="1.0"?><domain xmlns="urn:jboss:domain:10.0"/>`, "domain.xml");
    const standalone = p(server(""), "standalone.xml");
    const list = validateConfigSet([domain, standalone]).map((i) => i.id);
    assert.ok(list.includes("set-domain-without-host"));
    assert.ok(list.includes("set-mixed-versions"));
  });
  test("HTTPS no standalone sem DH 2048 no conf", () => {
    const standalone = p(server(undertow(`<https-listener name="https" max-post-size="1"/>`)), "standalone.xml");
    const conf = p(`JAVA_OPTS="-Xmx8g -Dfile.encoding=utf8"`, "standalone.conf");
    assert.ok(validateConfigSet([standalone, conf]).some((i) => i.id === "set-https-no-dh2048"));
    const ok = p(`JAVA_OPTS="-Xmx8g -Djdk.tls.ephemeralDHKeySize=2048"`, "standalone.conf");
    assert.ok(!validateConfigSet([standalone, ok]).some((i) => i.id === "set-https-no-dh2048"));
  });
});

describe("regra: proxy-address-forwarding (acesso via mobile/OAuth)", () => {
  const issue = (listeners: string) =>
    validateConfig(parseConfig(server(undertow(listeners)), "standalone.xml")).find((i) => i.id === "http-no-proxy-forwarding");
  test("só http-listener (HTTPS no proxy): atenção, com o artigo do proxy reverso e o de HTTPS", () => {
    const i = issue(`<http-listener name="default" socket-binding="http" max-post-size="1073741824"/>`);
    assert.equal(i?.severity, "media");
    assert.equal(i?.category, "https");
    assert.match(i?.reference ?? "", /pageId=877162376/);
    assert.ok(i?.alsoSee?.some((a) => /pageId=354472893/.test(a.url)));
  });
  test("com proxy-address-forwarding=\"true\" não aponta nada", () => {
    assert.equal(issue(`<http-listener name="default" socket-binding="http" proxy-address-forwarding="true"/>`), undefined);
  });
  test("com https-listener na plataforma fica só como informativo", () => {
    const i = issue(`<http-listener name="default" socket-binding="http"/><https-listener name="https" socket-binding="https" security-realm="r"/>`);
    assert.equal(i?.severity, "baixa");
  });
});
