import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { parseConfig } from "@/modules/support/config-parser";
import { validateConfig, validateConfigSet } from "@/modules/support/config-validation";
import { displayNames } from "@/modules/support/config-format";

const BAT = `set JAVA_HOME=/app/fluig/jdk-64\r
set JBOSS_HOME=\\app\\fluig\\appserver\r
set FLUIG_SERVER_MEMORY_MIN=2g\r
set FLUIG_SERVER_MEMORY_MAX=16g\r
if "x%FLUIG_SERVER_MEMORY_MIN%" == "x" (\r
  set "FLUIG_SERVER_MEMORY_MIN=2G"\r
)\r
if "x%FLUIG_SERVER_MEMORY_MAX%" == "x" (\r
  set "FLUIG_SERVER_MEMORY_MAX=4G"\r
)\r
rem set "JAVA_OPTS=%JAVA_OPTS% -Xdebug"\r
if not "x%JAVA_OPTS%" == "x" (\r
  echo "JAVA_OPTS already set in environment; overriding default settings with values: %JAVA_OPTS%"\r
  goto JAVA_OPTS_SET\r
)\r
set "JAVA_OPTS=%JAVA_OPTS% -Dfile.encoding=utf8 -Djdk.tls.ephemeralDHKeySize=2048"\r
set "JAVA_OPTS=%JAVA_OPTS% -Xms%FLUIG_SERVER_MEMORY_MIN% -Xmx%FLUIG_SERVER_MEMORY_MAX% -XX:MetaspaceSize=96M -XX:MaxMetaspaceSize=1024m"\r
:JAVA_OPTS_SET\r
`;

const SH = `## -*- shell-script -*- ##
if [ "x$FLUIG_SERVER_MEMORY_MAX" = "x" ]; then
   FLUIG_SERVER_MEMORY_MAX="8g"
fi
if [ "x$JAVA_OPTS" = "x" ]; then
   JAVA_OPTS="-Xms2g -Xmx$FLUIG_SERVER_MEMORY_MAX -XX:MaxMetaspaceSize=2g"
   JAVA_OPTS="$JAVA_OPTS -Dfile.encoding=utf8"
fi
# JAVA_OPTS="$JAVA_OPTS -agentlib:jdwp=transport=dt_socket"
JAVA_HOME="/opt/fluig/jdk-64"`;

describe("standalone.conf.bat (Windows)", () => {
  const c = parseConfig(BAT, "standalone.conf.bat");
  test("resolve %VAR% e ignora o padrão condicional quando a variável já foi definida", () => {
    assert.equal(c.kind, "conf");
    assert.equal(c.jvm?.xmx, "16g");
    assert.equal(c.jvm?.xms, "2g");
    assert.equal(c.facts?.heapMax, "16g");
    assert.equal(c.facts?.maxMetaspace, "1024m");
    assert.equal(c.facts?.confFormat, "bat");
  });
  test("linhas rem não contam", () => {
    assert.ok(!c.facts?.jvmOptions.includes("-Xdebug"));
  });
  test("regras: acima de 12g, Metaspace e JAVA_HOME de Linux no .bat", () => {
    const ids = validateConfig(c).map((i) => i.id);
    assert.ok(ids.includes("heap-above-12g"));
    assert.ok(ids.includes("metaspace-low"));
    assert.ok(ids.includes("conf-javahome-linux-path"));
    assert.ok(!ids.includes("no-xmx"));
  });
});

describe("standalone.conf (Linux)", () => {
  const c = parseConfig(SH, "standalone.conf");
  test("usa o padrão do if quando a variável não foi definida e expande $VAR", () => {
    assert.equal(c.jvm?.xmx, "8g");
    assert.equal(c.facts?.confFormat, "sh");
    assert.ok(!c.facts?.jvmOptions.some((o) => o.includes("jdwp")));
  });
  test("sem achado de JAVA_HOME num caminho Linux", () => {
    assert.ok(!validateConfig(c).some((i) => i.id.startsWith("conf-javahome")));
  });
});

describe("regras entre arquivos com o conf", () => {
  const host = parseConfig(
    `<?xml version="1.0"?><host xmlns="urn:jboss:domain:10.0"><servers><server name="fluig1"><jvm name="default"><heap max-size="\${env.FLUIG_SERVER_MEMORY_MAX:9g}" size="\${env.FLUIG_SERVER_MEMORY_MIN:2g}"/></jvm></server></servers></host>`,
    "host.xml",
  );
  const domain = parseConfig(`<?xml version="1.0"?><domain xmlns="urn:jboss:domain:10.0"/>`, "domain.xml");
  const conf = parseConfig(BAT, "standalone.conf.bat");
  test("domain.xml com o conf não pede o host.xml", () => {
    const ids = validateConfigSet([{ fileName: "domain.xml", parsed: domain }, { fileName: "standalone.conf.bat", parsed: conf }]).map((i) => i.id);
    assert.ok(!ids.includes("set-domain-without-host"));
  });
  test("host.xml com ${env.FLUIG_SERVER_MEMORY_MAX:9g} e conf com 16g", () => {
    const issues = validateConfigSet([{ fileName: "host.xml", parsed: host }, { fileName: "c", parsed: conf }]);
    const max = issues.find((i) => i.id === "set-heap-env-max");
    assert.match(max?.current ?? "", /9g.*16g/);
    assert.ok(!issues.some((i) => i.id === "set-heap-env-initial")); // 2g nos dois
  });
});

test("displayNames diferencia arquivos com o mesmo nome e usa a identificação", () => {
  assert.deepEqual(
    displayNames([{ fileName: "domain.xml" }, { fileName: "domain.xml", label: "PROD" }, { fileName: "domain.xml" }, { fileName: "host.xml" }]),
    ["domain.xml (1)", "PROD", "domain.xml (3)", "host.xml"],
  );
});
