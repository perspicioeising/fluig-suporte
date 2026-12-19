import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { maskConfigSecrets, parseConfig, resolveExpression } from "@/modules/support/config-parser";
import { describeJdbc, formatBytes, formatMemory, logLevelTone } from "@/modules/support/config-format";

const STANDALONE = `<?xml version="1.0" encoding="UTF-8"?>
<server xmlns="urn:jboss:domain:10.0">
  <system-properties>
    <property name="FLUIG_URL" value="http://10.0.2.4:8080"/>
    <property name="proxyPassword" value="segredo"/>
  </system-properties>
  <profile>
    <subsystem xmlns="urn:jboss:domain:logging:8.0">
      <periodic-rotating-file-handler autoflush="true" name="FILE">
        <file path="server.log" relative-to="jboss.server.log.dir"/>
        <suffix value=".yyyy-MM-dd"/>
        <level name="INFO"/>
      </periodic-rotating-file-handler>
      <size-rotating-file-handler name="SIZED">
        <file path="outro.log"/>
        <rotate-size value="5120k"/>
        <max-backup-index value="20"/>
      </size-rotating-file-handler>
      <root-logger><level name="INFO"/></root-logger>
    </subsystem>
    <subsystem xmlns="urn:jboss:domain:datasources:5.0">
      <datasources>
        <datasource jta="true" jndi-name="java:/jdbc/FluigDS" pool-name="FluigDS" enabled="true">
          <connection-url>\${env.FLUIG_DATABASE_URL:jdbc:mysql://db.local:3306/fluig?useSSL=false&amp;x=1}</connection-url>
          <driver>mysqlDriver</driver>
          <pool>
            <min-pool-size>\${env.FLUIG_CONFIG_DATABASE_MIN_POOL_SIZE:10}</min-pool-size>
            <max-pool-size>\${env.FLUIG_CONFIG_DATABASE_MAX_POOL_SIZE:20}</max-pool-size>
          </pool>
          <security><user-name>\${env.FLUIG_DATABASE_USER:fluig}</user-name><password>x</password></security>
        </datasource>
      </datasources>
    </subsystem>
    <subsystem xmlns="urn:jboss:domain:ejb3:6.0">
      <pools><bean-instance-pools>
        <strict-max-pool max-pool-size="\${FLUIG_CONFIG_SERVER_STATELESS_MAX_POOL_SIZE:30}" name="slsb-strict-max-pool"/>
        <strict-max-pool max-pool-size="1" name="mdb-strict-single-pool"/>
      </bean-instance-pools></pools>
    </subsystem>
    <subsystem xmlns="urn:jboss:domain:transactions:5.0">
      <coordinator-environment default-timeout="\${COORDINATOR_ENVIRONMENT_TIMEOUT:300}"/>
    </subsystem>
    <subsystem xmlns="urn:jboss:domain:undertow:10.0">
      <server name="default-server">
        <http-listener max-post-size="1073741824" name="default" proxy-address-forwarding="true" socket-binding="http"/>
        <https-listener name="https" socket-binding="https" enabled-protocols="TLSv1.3"/>
      </server>
    </subsystem>
    <subsystem xmlns="urn:jboss:domain:webservices:2.0">
      <wsdl-host>\${jboss.bind.address:jbossws.undefined.host}</wsdl-host>
    </subsystem>
  </profile>
</server>`;

const HOST = `<?xml version="1.0" encoding="UTF-8"?>
<host xmlns="urn:jboss:domain:10.0" name="master">
  <jvms>
    <jvm name="default"><heap max-size="256m" size="64m"/></jvm>
  </jvms>
  <servers>
    <server auto-start="true" group="fluig" name="fluig1">
      <jvm name="default">
        <heap max-size="\${env.FLUIG_SERVER_MEMORY_MAX:9g}" size="\${env.FLUIG_SERVER_MEMORY_MIN:2g}"/>
        <jvm-options>
          <option value="-Dfile.encoding=utf8"/>
          <option value="-XX:MaxMetaspaceSize=1024m"/>
          <option value="-Djavax.net.ssl.keyStorePassword=abc"/>
          <!-- Debug
          <option value="-Xdebug"/>
          Fim Debug -->
        </jvm-options>
      </jvm>
    </server>
  </servers>
</host>`;

describe("resolveExpression", () => {
  test("usa o valor padrão e guarda a variável", () => {
    assert.deepEqual(resolveExpression("${env.X:4g}"), { value: "4g", vars: ["env.X"] });
  });
  test("resolve expressões aninhadas e URLs com dois-pontos", () => {
    assert.deepEqual(resolveExpression("${a:${b:false}}"), { value: "false", vars: ["a", "b"] });
    assert.equal(resolveExpression("${env.URL:jdbc:mysql://h:3306/db}").value, "jdbc:mysql://h:3306/db");
  });
  test("sem padrão vira null; texto comum fica igual", () => {
    assert.equal(resolveExpression("${X}").value, null);
    assert.equal(resolveExpression("300").value, "300");
  });
});

describe("fatos da configuração", () => {
  const c = parseConfig(maskConfigSecrets(STANDALONE), "standalone.xml");
  const f = c.facts!;

  test("datasource com ${env:padrão} mostra o padrão e as variáveis", () => {
    const ds = c.datasources[0];
    assert.equal(ds.minPoolSize, 10);
    assert.equal(ds.maxPoolSize, 20);
    assert.equal(ds.userName, "fluig");
    assert.equal(ds.connectionUrl, "jdbc:mysql://db.local:3306/fluig?useSSL=false&x=1");
    assert.ok(ds.envVars?.includes("env.FLUIG_DATABASE_URL"));
  });

  test("listeners, filas, transação e wsdl-host", () => {
    assert.deepEqual(f.httpListeners, [{ name: "default", maxPostSize: 1073741824, proxyAddressForwarding: true }]);
    assert.equal(f.httpsListeners[0].enabledProtocols, "TLSv1.3");
    assert.equal(f.httpsListeners[0].maxPostSize, null);
    assert.deepEqual(f.ejbPools, [
      { name: "slsb-strict-max-pool", maxPoolSize: 30 },
      { name: "mdb-strict-single-pool", maxPoolSize: 1 },
    ]);
    assert.equal(f.transactionTimeout, 300);
    assert.equal(f.wsdlHost, "jbossws.undefined.host");
  });

  test("handlers de log por período e por tamanho", () => {
    const file = f.logHandlers.find((h) => h.name === "FILE")!;
    assert.equal(file.rotation, "periodic");
    assert.equal(file.suffix, ".yyyy-MM-dd");
    assert.equal(file.level, "INFO");
    const sized = f.logHandlers.find((h) => h.name === "SIZED")!;
    assert.equal(sized.rotation, "size");
    assert.equal(sized.rotateSize, "5120k");
    assert.equal(sized.maxBackupIndex, 20);
  });

  test("propriedade com senha é mascarada", () => {
    assert.equal(f.systemProperties.find((p) => p.name === "proxyPassword")?.value, "***");
    assert.equal(f.systemProperties.find((p) => p.name === "FLUIG_URL")?.value, "http://10.0.2.4:8080");
  });

  test("conta as expressões ${...}", () => {
    assert.ok(f.envExpressions >= 7);
  });
});

describe("host.xml", () => {
  const c = parseConfig(HOST, "host.xml");
  test("lê a JVM do servidor (não a do host controller) e ignora opções comentadas", () => {
    assert.equal(c.facts!.heapMax, "9g");
    assert.equal(c.facts!.heapInitial, "2g");
    assert.equal(c.facts!.maxMetaspace, "1024m");
    assert.equal(c.facts!.serverName, "fluig1");
    assert.ok(!c.facts!.jvmOptions.includes("-Xdebug"));
    assert.ok(c.facts!.jvmOptions.includes("-Djavax.net.ssl.keyStorePassword=***"));
  });
  test("não avisa falta de datasource no host.xml", () => {
    assert.deepEqual(c.warnings, []);
  });
});

describe("standalone.conf", () => {
  test("ignora linhas comentadas", () => {
    const c = parseConfig(`# JAVA_OPTS="-Xms1g -Xmx2g"\nJAVA_OPTS="-Xms3g -Xmx8g -XX:MaxMetaspaceSize=2g"`, "standalone.conf");
    assert.equal(c.jvm?.xmx, "8g");
    assert.equal(c.facts?.heapMax, "8g");
    assert.equal(c.facts?.maxMetaspace, "2g");
  });
});

describe("formatação", () => {
  test("formatBytes e formatMemory", () => {
    assert.equal(formatBytes(1073741824), "1 GB");
    assert.equal(formatBytes(2147483648), "2 GB");
    assert.equal(formatBytes(null), null);
    assert.equal(formatMemory("9g"), "9 GB");
    assert.equal(formatMemory("1024m"), "1024 MB");
  });
  test("describeJdbc reconhece os bancos homologados", () => {
    assert.deepEqual(describeJdbc("jdbc:mysql://db.local:3306/fluig?useSSL=false"), { engine: "MySQL", host: "db.local:3306", database: "fluig" });
    assert.deepEqual(describeJdbc("jdbc:sqlserver://10.0.0.1:1433;databaseName=FLUIG;trustServerCertificate=true"), {
      engine: "SQL Server",
      host: "10.0.0.1:1433",
      database: "FLUIG",
    });
    assert.deepEqual(describeJdbc("jdbc:oracle:thin:@ora.local:1521:ORCL"), { engine: "Oracle", host: "ora.local:1521", database: "ORCL" });
    assert.equal(describeJdbc("qualquer").engine, null);
  });
  test("logLevelTone", () => {
    assert.equal(logLevelTone("OFF"), "danger");
    assert.equal(logLevelTone("DEBUG"), "accent");
    assert.equal(logLevelTone("INFO"), "muted");
  });
});
