/**
 * Parser dos arquivos de configuração do Fluig (JBoss/WildFly): standalone.xml (2.0+),
 * domain.xml + host.xml (até 1.8.2) e standalone.conf. Função pura (sem I/O).
 * Extrai os pontos que importam para o suporte e MASCARA segredos (senhas de datasource).
 */

import { XMLParser } from "fast-xml-parser";

export type ConfigFileKind = "standalone" | "domain" | "host" | "conf" | "desconhecido";

/** Família de arquivo por versão do Fluig. */
export const KIND_INFO: Record<ConfigFileKind, { label: string; versionHint: string | null }> = {
  standalone: { label: "standalone.xml", versionHint: "2.0+" },
  domain: { label: "domain.xml", versionHint: "até 1.8.2" },
  host: { label: "host.xml", versionHint: "até 1.8.2" },
  conf: { label: "standalone.conf", versionHint: null },
  desconhecido: { label: "arquivo desconhecido", versionHint: null },
};

export type Datasource = {
  poolName: string;
  jndi: string;
  driver: string;
  /** URL de conexão; em `${env.X:padrão}`, o valor padrão (o que vale se a variável não existir). */
  connectionUrl: string;
  userName: string | null;
  minPoolSize: number | null;
  maxPoolSize: number | null;
  enabled: boolean;
  jta: boolean;
  /** Variáveis de ambiente que podem sobrescrever os valores acima (ex.: env.FLUIG_DATABASE_URL). */
  envVars?: string[];
  /** Há <password> no arquivo (senha não encriptada via security-domain). */
  hasPassword?: boolean;
  securityDomain?: string | null;
  /** Há validação de conexão (valid-connection-checker ou check-valid-connection-sql). */
  hasValidation?: boolean;
};

export type LoggerConfig = { category: string; level: string };

/** Handler de arquivo de log (server.log e afins): como e quando o arquivo é rotacionado. */
export type LogHandler = {
  name: string;
  /** periodic = um arquivo por período (padrão: por dia); size = por tamanho. */
  rotation: "periodic" | "size";
  enabled: boolean;
  level: string | null;
  file: string | null;
  suffix: string | null;
  rotateSize: string | null;
  maxBackupIndex: number | null;
};

/**
 * Valores lidos do XML/conf que importam para o suporte, além de datasources e loggers.
 * Opcional em ParsedConfig: análises salvas antes desta versão não têm.
 */
export type ConfigFacts = {
  /** Memória da JVM: host.xml (<heap>) ou standalone.conf (-Xms/-Xmx). */
  heapInitial: string | null;
  heapMax: string | null;
  maxMetaspace: string | null;
  /** Opções da JVM do servidor (host.xml), sem as comentadas. */
  jvmOptions: string[];
  /** Nome do servidor no host.xml (<server name>), quando houver. */
  serverName: string | null;
  httpListeners: { name: string; maxPostSize: number | null; proxyAddressForwarding: boolean }[];
  httpsListeners: { name: string; maxPostSize: number | null; enabledProtocols: string | null; cipherSuites: string | null }[];
  /** Filas assíncronas (EJB strict-max-pool). */
  ejbPools: { name: string; maxPoolSize: number | null }[];
  /** Tempo de transação em segundos (coordinator-environment default-timeout). */
  transactionTimeout: number | null;
  wsdlHost: string | null;
  /** <wsdl-uri-scheme> (https quando os WSDLs devem sair com https). */
  wsdlUriScheme?: string | null;
  /** Valor do header Access-Control-Allow-Origin configurado (CORS), quando houver. */
  corsAllowOrigin?: string | null;
  systemProperties: { name: string; value: string }[];
  logHandlers: LogHandler[];
  /** Interfaces de rede (<interface name><inet-address value>). */
  interfaces?: { name: string; address: string | null }[];
  /** Portas (<socket-binding name port>) e destinos externos (<outbound-socket-binding> → host:porta). */
  socketBindings?: { name: string; port: string | null }[];
  outboundBindings?: { name: string; destination: string | null }[];
  /** standalone.conf(.bat): variáveis FLUIG_*, JAVA_HOME e JBOSS_HOME já resolvidas. */
  confVariables?: Record<string, string>;
  /** standalone.conf: "sh" (Linux) ou "bat" (Windows), pela sintaxe. */
  confFormat?: "sh" | "bat";
  /** host.xml: variáveis de ambiente que podem trocar a memória (ex.: env.FLUIG_SERVER_MEMORY_MAX). */
  heapVars?: { initial: string[]; max: string[] };
  /** Quantos valores vêm de `${...:padrão}` (o valor real pode vir de variável de ambiente). */
  envExpressions: number;
};

/**
 * `${env.X:4g}` → { value: "4g", vars: ["env.X"] }. Aninhado (`${a:${b:false}}`) resolve até o fim.
 * Sem padrão (`${X}`), value = null. Texto comum volta como está.
 */
export function resolveExpression(raw: string): { value: string | null; vars: string[] } {
  const vars: string[] = [];
  let v: string | null = raw.trim();
  for (let i = 0; i < 5 && v; i++) {
    const m = /^\$\{([^:}]+)(?::([\s\S]*))?\}$/.exec(v);
    if (!m) break;
    vars.push(m[1]);
    v = m[2] ?? null;
  }
  return { value: v, vars };
}

export type ParsedConfig = {
  kind: ConfigFileKind;
  /** Versão do namespace raiz (ex.: "urn:jboss:domain:10.0"). */
  rootNamespace: string | null;
  datasources: Datasource[];
  loggers: LoggerConfig[];
  rootLoggerLevel: string | null;
  /** Memória/JVM (só do .conf). */
  jvm: {
    memoryMin: string | null;
    memoryMax: string | null;
    xms: string | null;
    xmx: string | null;
    metaspace: string | null;
    maxMetaspace: string | null;
    javaHome: string | null;
    jbossHome: string | null;
  } | null;
  facts?: ConfigFacts;
  warnings: string[];
};

const PASSWORD_RE = /(<password>)([\s\S]*?)(<\/password>)/gi;

/** Oculta senhas de datasource antes de qualquer exibição. Pura. */
export function maskConfigSecrets(xml: string): string {
  return xml.replace(PASSWORD_RE, (_m, a, _v, c) => `${a}***${c}`);
}

function num(v: unknown): number | null {
  const s = String(v ?? "").trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Atributo como texto, já resolvido de `${...:padrão}`; null se ausente. */
function attr(node: Record<string, unknown> | undefined, name: string): string | null {
  const v = node?.[`@_${name}`];
  if (v === undefined || v === null) return null;
  return resolveExpression(String(v)).value;
}

/** Valor de `<tag value="..."/>` filho (ex.: <rotate-size value="5120k"/>). */
function childValue(node: Record<string, unknown>, tag: string, key = "value"): string | null {
  const child = asArray(node[tag])[0] as Record<string, unknown> | undefined;
  return child && typeof child === "object" ? attr(child, key) : null;
}

/** Propriedade/opção cujo valor é segredo (senha de proxy, keystore etc.). */
const SECRET_NAME_RE = /pass(word)?|senha|secret|token/i;
/** "-Dalgo.password=xyz" → "-Dalgo.password=***". */
function maskOption(opt: string): string {
  const m = /^(-D[^=]+)=/.exec(opt);
  return m && SECRET_NAME_RE.test(m[1]) ? `${m[1]}=***` : opt;
}

/** Conta expressões `${...}` no texto bruto (fora de comentários). */
function countExpressions(xml: string): number {
  return (xml.replace(/<!--[\s\S]*?-->/g, "").match(/\$\{[^}]+\}/g) ?? []).length;
}

function parseFacts(tree: unknown, xml: string): ConfigFacts {
  // host.xml: a JVM do servidor fica em <servers><server><jvm>; a de <jvms> é do host controller.
  const servers = findAll(tree, "servers").flatMap((s) => asArray(s["server"]) as Record<string, unknown>[]);
  const server = servers.find((s) => s && typeof s === "object" && s["jvm"]);
  const jvm = server ? (asArray(server["jvm"])[0] as Record<string, unknown>) : undefined;
  const heap = jvm ? (asArray(jvm["heap"])[0] as Record<string, unknown> | undefined) : undefined;
  const jvmOptions = jvm
    ? findAll(jvm, "option").map((o) => attr(o, "value")).filter((v): v is string => !!v).map(maskOption)
    : [];
  const maxMetaspace = jvmOptions.map((o) => /^-XX:MaxMetaspaceSize=(.+)$/.exec(o)?.[1]).find(Boolean) ?? null;

  const wsdl = findAll(tree, "subsystem")
    .map((s) => s["wsdl-host"])
    .find((v) => v !== undefined && typeof v !== "object");

  const handlers: LogHandler[] = [];
  for (const [tag, rotation] of [["periodic-rotating-file-handler", "periodic"], ["size-rotating-file-handler", "size"]] as const) {
    for (const h of findAll(tree, tag)) {
      handlers.push({
        name: String(h["@_name"] ?? ""),
        rotation,
        enabled: String(h["@_enabled"] ?? "true") !== "false",
        level: childValue(h, "level", "name"),
        file: childValue(h, "file", "path"),
        suffix: childValue(h, "suffix"),
        rotateSize: childValue(h, "rotate-size"),
        maxBackupIndex: num(childValue(h, "max-backup-index")),
      });
    }
  }

  const exprVars = (name: string) => {
    const v = heap?.[`@_${name}`];
    return v === undefined || v === null ? [] : resolveExpression(String(v)).vars;
  };
  const firstChild = (n: Record<string, unknown>, tag: string) => asArray(n[tag])[0] as Record<string, unknown> | undefined;
  const interfaces = findAll(tree, "interface")
    .filter((i) => i["@_name"] !== undefined)
    .map((i) => {
      const inet = firstChild(i, "inet-address");
      const address = inet ? attr(inet, "value") : i["any-address"] !== undefined ? "any-address" : i["loopback"] !== undefined ? "loopback" : null;
      return { name: String(i["@_name"]), address };
    });
  const socketBindings = findAll(tree, "socket-binding")
    .filter((b) => b["@_name"] !== undefined)
    .map((b) => ({ name: String(b["@_name"]), port: attr(b, "port") }));
  const outboundBindings = findAll(tree, "outbound-socket-binding").map((b) => {
    const d = firstChild(b, "remote-destination");
    const host = d ? attr(d, "host") : null;
    const port = d ? attr(d, "port") : null;
    return { name: String(b["@_name"] ?? ""), destination: host ? `${host}${port ? `:${port}` : ""}` : null };
  });
  return {
    interfaces,
    socketBindings,
    outboundBindings,
    heapVars: { initial: exprVars("size"), max: exprVars("max-size") },
    heapInitial: attr(heap, "size"),
    heapMax: attr(heap, "max-size"),
    maxMetaspace,
    jvmOptions,
    serverName: server ? attr(server, "name") : null,
    httpListeners: findAll(tree, "http-listener").map((l) => ({
      name: String(l["@_name"] ?? ""),
      maxPostSize: num(attr(l, "max-post-size")),
      proxyAddressForwarding: attr(l, "proxy-address-forwarding") === "true",
    })),
    httpsListeners: findAll(tree, "https-listener").map((l) => ({
      name: String(l["@_name"] ?? ""),
      maxPostSize: num(attr(l, "max-post-size")),
      enabledProtocols: attr(l, "enabled-protocols"),
      cipherSuites: attr(l, "enabled-cipher-suites"),
    })),
    ejbPools: findAll(tree, "strict-max-pool").map((p) => ({
      name: String(p["@_name"] ?? ""),
      maxPoolSize: num(attr(p, "max-pool-size")),
    })),
    transactionTimeout: num(attr(findAll(tree, "coordinator-environment")[0], "default-timeout")),
    wsdlHost: wsdl !== undefined ? resolveExpression(String(wsdl)).value : null,
    wsdlUriScheme: (() => {
      const v = findAll(tree, "subsystem").map((s) => s["wsdl-uri-scheme"]).find((x) => x !== undefined && typeof x !== "object");
      return v !== undefined ? resolveExpression(String(v)).value : null;
    })(),
    corsAllowOrigin: attr(
      findAll(tree, "response-header").find((h) => String(h["@_header-name"] ?? "").toLowerCase() === "access-control-allow-origin"),
      "header-value",
    ),
    systemProperties: findAll(tree, "system-properties")
      .flatMap((sp) => asArray(sp["property"]) as Record<string, unknown>[])
      .filter((p) => p && typeof p === "object")
      .map((p) => {
        const name = String(p["@_name"] ?? "");
        return { name, value: SECRET_NAME_RE.test(name) ? "***" : (attr(p, "value") ?? "") };
      })
      .filter((p) => p.name),
    logHandlers: handlers,
    envExpressions: countExpressions(xml),
  };
}

function asArray<T>(v: T | T[] | undefined): T[] {
  if (v === undefined || v === null) return [];
  return Array.isArray(v) ? v : [v];
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  parseAttributeValue: false,
  parseTagValue: true,
  trimValues: true,
  // Mantém só o nome local das tags (sem prefixo de namespace), para navegar sem saber o prefixo.
  transformTagName: (tag) => tag.replace(/^.*:/, ""),
});

/**
 * Descobre o tipo pela RAIZ (primeiro elemento após a declaração <?xml?>), não por qualquer
 * ocorrência: standalone usa <server>, domain usa <domain>, host usa <host>. Cuidado: há um
 * <host> interno no subsistema undertow do standalone — por isso ancoramos na raiz.
 */
function detectKind(xml: string): { kind: ConfigFileKind; rootNamespace: string | null } {
  // remove declaração XML e comentários iniciais, pega o primeiro elemento de abertura
  const withoutProlog = xml.replace(/^\uFEFF/, "").replace(/<\?xml[\s\S]*?\?>/, "").replace(/<!--[\s\S]*?-->/g, "");
  const root = /<(?:[\w.-]+:)?([A-Za-z][\w.-]*)\b[^>]*>/.exec(withoutProlog);
  if (!root) return { kind: "desconhecido", rootNamespace: null };
  const tag = root[1].replace(/^.*:/, "").toLowerCase();
  const ns = /xmlns="([^"]+)"/.exec(root[0])?.[1] ?? null;
  const kind: ConfigFileKind =
    tag === "server" ? "standalone" : tag === "domain" ? "domain" : tag === "host" ? "host" : "desconhecido";
  return { kind, rootNamespace: ns };
}

/** Procura recursivamente todos os nós com um dado nome local (após transformTagName). */
function findAll(node: unknown, name: string, out: Record<string, unknown>[] = []): Record<string, unknown>[] {
  if (!node || typeof node !== "object") return out;
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    if (key === name) for (const v of asArray(value)) if (v && typeof v === "object") out.push(v as Record<string, unknown>);
    for (const v of asArray(value)) findAll(v, name, out);
  }
  return out;
}

function parseDatasources(tree: unknown, warnings: string[]): Datasource[] {
  const nodes = findAll(tree, "datasource");
  const out: Datasource[] = [];
  for (const ds of nodes) {
    const pool = asArray(ds["pool"])[0] as Record<string, unknown> | undefined;
    const security = asArray(ds["security"])[0] as Record<string, unknown> | undefined;
    const envVars: string[] = [];
    // Resolve `${env.X:padrão}` para o padrão e guarda a variável que pode sobrescrevê-lo.
    const read = (v: unknown): string | null => {
      if (v === undefined || v === null || typeof v === "object") return null;
      const r = resolveExpression(String(v));
      envVars.push(...r.vars);
      return r.value;
    };
    const userName = read(security?.["user-name"]);
    out.push({
      poolName: String(ds["@_pool-name"] ?? ""),
      jndi: String(ds["@_jndi-name"] ?? ""),
      driver: String(asArray(ds["driver"])[0] ?? ""),
      connectionUrl: read(asArray(ds["connection-url"])[0]) ?? "",
      userName,
      minPoolSize: pool ? num(read(pool["min-pool-size"])) : null,
      maxPoolSize: pool ? num(read(pool["max-pool-size"])) : null,
      enabled: String(ds["@_enabled"] ?? "true") !== "false",
      jta: String(ds["@_jta"] ?? "false") === "true",
      envVars: [...new Set(envVars)],
      hasPassword: security ? security["password"] !== undefined : false,
      securityDomain: security?.["security-domain"] != null ? String(security["security-domain"]) : null,
      hasValidation: findAll(ds, "validation").some((v) => v["valid-connection-checker"] !== undefined || v["check-valid-connection-sql"] !== undefined),
    });
  }
  if (nodes.length === 0) warnings.push("Nenhum datasource encontrado no arquivo.");
  return out;
}

function parseLoggers(tree: unknown): { loggers: LoggerConfig[]; rootLevel: string | null } {
  const loggers = findAll(tree, "logger").map((l) => ({
    category: String(l["@_category"] ?? ""),
    level: String((asArray(l["level"])[0] as Record<string, unknown> | undefined)?.["@_name"] ?? ""),
  }));
  const root = findAll(tree, "root-logger")[0];
  const rootLevel = root ? String((asArray(root["level"])[0] as Record<string, unknown> | undefined)?.["@_name"] ?? "") : null;
  return { loggers: loggers.filter((l) => l.category && l.level), rootLevel: rootLevel || null };
}

/**
 * standalone.conf (Linux, shell) e standalone.conf.bat (Windows, batch): não são XML. Lê as
 * atribuições em ordem, ignora comentários (#, rem, ::), respeita os padrões condicionais
 * (`if "x%VAR%" == "x" ( set "VAR=4G" )` / `if [ "x$VAR" = "x" ]; then VAR=4G`), junta os
 * pedaços do JAVA_OPTS e expande %VAR%, $VAR e ${VAR}.
 */
function parseConf(text: string): ParsedConfig {
  const vars = new Map<string, string>();
  const optParts: string[] = [];
  // Variável cujo bloco "if vazio" está aberto: dentro dele, a atribuição só vale se ainda não houver valor.
  let fallbackVar: string | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || /^(#|rem\b|::|@?echo\b)/i.test(line)) continue;
    const cond = /^if\s+(?:\[\s*)?"x[%$]\{?(\w+)\}?%?"\s*==?\s*"x"/i.exec(line);
    if (cond) {
      fallbackVar = cond[1];
      continue;
    }
    if (/^(\)|fi\b)/i.test(line)) {
      fallbackVar = null;
      continue;
    }
    if (/^if\b|^goto\b|^:/i.test(line)) continue;
    const m = /^(?:set\s+|export\s+)?"?([A-Za-z_]\w*)=(.*)$/i.exec(line);
    if (!m) continue;
    const name = m[1];
    const value = m[2].trim().replace(/^"|"$/g, "").replace(/"\s*$/, "");
    if (name.toUpperCase() === "JAVA_OPTS") {
      optParts.push(value);
      continue;
    }
    if (fallbackVar === name && vars.has(name)) continue;
    vars.set(name, value);
  }
  const expand = (s: string) =>
    s.replace(/%(\w+)%|\$\{(\w+)\}|\$(\w+)/g, (all, a, b, c) => {
      const n = (a ?? b ?? c) as string;
      if (n.toUpperCase() === "JAVA_OPTS") return "";
      return vars.get(n) ?? all;
    });
  const javaOpts = optParts.map(expand).join(" ");
  const options = [...new Set(javaOpts.split(/\s+/).filter((o) => o.startsWith("-")).map(maskOption))];
  const flag = (re: RegExp) => re.exec(javaOpts)?.[1] ?? null;
  const xms = flag(/-Xms(\S+)/);
  const xmx = flag(/-Xmx(\S+)/);
  const maxMetaspace = flag(/-XX:MaxMetaspaceSize=(\S+)/);
  const facts: ConfigFacts = {
    heapInitial: xms,
    heapMax: xmx,
    maxMetaspace,
    jvmOptions: options,
    serverName: null,
    httpListeners: [],
    httpsListeners: [],
    ejbPools: [],
    transactionTimeout: null,
    wsdlHost: null,
    systemProperties: [],
    logHandlers: [],
    envExpressions: 0,
    confFormat: /^\s*(set\s|rem\b|::|@?echo\s+off)/im.test(text) || /%\w+%/.test(text) ? "bat" : "sh",
    confVariables: Object.fromEntries([...vars].filter(([k]) => /^FLUIG_|^JAVA_HOME$|^JBOSS_HOME$/.test(k))),
  };
  return {
    facts,
    kind: "conf",
    rootNamespace: null,
    datasources: [],
    loggers: [],
    rootLoggerLevel: null,
    jvm: {
      memoryMin: vars.get("FLUIG_SERVER_MEMORY_MIN") ?? null,
      memoryMax: vars.get("FLUIG_SERVER_MEMORY_MAX") ?? null,
      xms,
      xmx,
      metaspace: flag(/-XX:MetaspaceSize=(\S+)/),
      maxMetaspace,
      javaHome: vars.get("JAVA_HOME") ?? null,
      jbossHome: vars.get("JBOSS_HOME") ?? null,
    },
    warnings: optParts.length === 0 ? ["Nenhum JAVA_OPTS ativo encontrado (todas as linhas estão comentadas?)."] : [],
  };
}

/** Interpreta um arquivo de configuração. `fileName` ajuda a decidir entre .conf e XML. */
export function parseConfig(content: string, fileName = ""): ParsedConfig {
  const text = content.trim();
  const looksXml = text.startsWith("<") || /\.(xml)$/i.test(fileName);
  if (!looksXml || /\.conf(\.bat)?$/i.test(fileName)) {
    if (/JAVA_OPTS|JBOSS_HOME|FLUIG_SERVER_MEMORY/.test(text)) return parseConf(text);
  }

  const { kind, rootNamespace } = detectKind(text);
  const warnings: string[] = [];
  if (kind === "desconhecido") {
    warnings.push("Não foi possível reconhecer a raiz (standalone, domain ou host).");
    return { kind, rootNamespace, datasources: [], loggers: [], rootLoggerLevel: null, jvm: null, warnings };
  }

  let tree: unknown;
  try {
    tree = parser.parse(text);
  } catch {
    warnings.push("XML inválido ou malformado.");
    return { kind, rootNamespace, datasources: [], loggers: [], rootLoggerLevel: null, jvm: null, warnings };
  }

  // host.xml não tem datasources: o aviso só confundiria.
  const datasources = parseDatasources(tree, kind === "host" ? [] : warnings);
  const { loggers, rootLevel } = parseLoggers(tree);
  const facts = parseFacts(tree, text);

  return { kind, rootNamespace, datasources, loggers, rootLoggerLevel: rootLevel, jvm: null, facts, warnings };
}

/** "16G"/"4096m"/"512M" -> bytes (aproximado). null se não reconhecer. */
export function parseMemory(value: string | null): number | null {
  if (!value) return null;
  const m = /^(\d+(?:\.\d+)?)\s*([kmgt])?b?$/i.exec(value.trim());
  if (!m) return null;
  const n = Number(m[1]);
  const unit = (m[2] ?? "").toLowerCase();
  const mult = unit === "t" ? 2 ** 40 : unit === "g" ? 2 ** 30 : unit === "m" ? 2 ** 20 : unit === "k" ? 2 ** 10 : 1;
  return n * mult;
}
