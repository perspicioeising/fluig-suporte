/**
 * Regras de validação dos arquivos de configuração do Fluig. Função pura.
 * Cada regra aponta um FATO observável; não conclui causa sem evidência.
 *
 * Regra de versão (informada pelo usuário / cliente):
 *  - standalone.xml → Fluig 2.0+
 *  - domain.xml + host.xml → até 1.8.2 (modo domain)
 */

import { KIND_INFO, parseMemory, type ConfigFacts, type ParsedConfig } from "./config-parser";
import type { Severity } from "./known-issues";

/** Assunto do achado: a tela agrupa por ele. */
export type ConfigCategory = "versao" | "memoria" | "banco" | "https" | "logs" | "desempenho" | "rede";
export const CATEGORY_LABEL: Record<ConfigCategory, string> = {
  versao: "Versão e arquivo",
  memoria: "Memória da JVM",
  banco: "Banco de dados",
  https: "HTTPS e segurança",
  logs: "Logs",
  desempenho: "Desempenho",
  rede: "Rede e integrações",
};

export type ConfigIssue = {
  id: string;
  severity: Severity;
  title: string;
  detail: string;
  /** Opcional: análises salvas antes desta versão não têm (a tela trata como "versao"). */
  category?: ConfigCategory;
  /** Valor encontrado no arquivo e o indicado pela documentação, quando fizer sentido. */
  current?: string;
  expected?: string;
  /** Procedimento oficial, quando houver. */
  reference?: string;
  /** Título do procedimento oficial (exibido no link). */
  referenceTitle?: string;
  /** Outros artigos oficiais sobre o mesmo ponto. */
  alsoSee?: { title: string; url: string }[];
  /**
   * Termos de busca (pt-BR) para localizar a página oficial correspondente na base
   * (search_kb_chunks). Curados para casar com os títulos do TDN já ingeridos.
   */
  kbQuery?: string;
};

/** Categorias de logger do Fluig cujos logs o suporte costuma precisar. */
const FLUIG_LOG_CATEGORIES = [
  "com.datasul.technology.webdesk.workflow",
  "com.datasul.technology.webdesk.customization",
  "com.datasul.technology.webdesk.dataset",
];

export type VersionContext = {
  /** Versão do Fluig informada pelo analista (ex.: "2.0.0", "1.8.2"), ou null. */
  fluigVersion: string | null;
  /** RAM total da máquina informada, em GB, ou null. */
  ramGb: number | null;
};

function majorMinor(version: string | null): [number, number] | null {
  if (!version) return null;
  const m = /(\d+)\.(\d+)/.exec(version);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

/** true se a versão informada é 2.0 ou maior. */
function isV2Plus(version: string | null): boolean | null {
  const mm = majorMinor(version);
  return mm ? mm[0] >= 2 : null;
}

export function validateConfig(config: ParsedConfig, ctx: VersionContext = { fluigVersion: null, ramGb: null }): ConfigIssue[] {
  const issues: ConfigIssue[] = [];
  const add = (i: ConfigIssue) => issues.push(i);

  // 1. Coerência de versão x tipo de arquivo
  const v2 = isV2Plus(ctx.fluigVersion);
  if (v2 !== null) {
    if (config.kind === "standalone" && v2 === false) {
      add({
        id: "version-standalone-old",
        severity: "alta",
        category: "versao",
        title: "standalone.xml com versão informada anterior à 2.0",
        detail: `Você informou a versão ${ctx.fluigVersion}, mas standalone.xml é usado a partir da 2.0. Até a 1.8.2 a configuração fica em domain.xml + host.xml.`,
      });
    }
    if ((config.kind === "domain" || config.kind === "host") && v2 === true) {
      add({
        id: "version-domain-new",
        severity: "alta",
        category: "versao",
        title: `${KIND_INFO[config.kind].label} com versão informada 2.0 ou superior`,
        detail: `Você informou a versão ${ctx.fluigVersion}. A partir da 2.0 a configuração foi unificada em standalone.xml; ${KIND_INFO[config.kind].label} é de versões até a 1.8.2.`,
      });
    }
  }

  // 2. Memória (só faz sentido no .conf)
  if (config.jvm) {
    const xmx = parseMemory(config.jvm.xmx);
    const xms = parseMemory(config.jvm.xms);
    const ram = ctx.ramGb != null ? ctx.ramGb * 2 ** 30 : null;
    if (xmx && ram && xmx > ram) {
      add({
        id: "xmx-above-ram",
        severity: "alta",
        category: "memoria",
        current: config.jvm.xmx ?? undefined,
        title: "Memória máxima da JVM acima da RAM informada",
        detail: `-Xmx está em ${config.jvm.xmx}, acima da RAM informada (${ctx.ramGb} GB). A JVM pode não iniciar ou o SO pode derrubar o processo.`,
        kbQuery: "modelo de dimensionamento",
      });
    }
    if (xmx && ram && xmx <= ram && xmx > ram * 0.9) {
      add({
        id: "xmx-near-ram",
        severity: "media",
        category: "memoria",
        current: config.jvm.xmx ?? undefined,
        title: "Memória máxima da JVM muito próxima da RAM total",
        detail: `-Xmx (${config.jvm.xmx}) ocupa mais de 90% da RAM (${ctx.ramGb} GB), deixando pouco para o SO e o cache. Considere folga.`,
        kbQuery: "consumo de memória",
      });
    }
    if (xms && xmx && xms > xmx) {
      add({
        id: "xms-above-xmx",
        severity: "alta",
        category: "memoria",
        current: `-Xms ${config.jvm.xms} · -Xmx ${config.jvm.xmx}`,
        title: "Memória inicial maior que a máxima",
        detail: `-Xms (${config.jvm.xms}) é maior que -Xmx (${config.jvm.xmx}); a JVM não inicia com essa combinação.`,
      });
    }
    if (!xmx) {
      add({
        id: "no-xmx",
        severity: "media",
        category: "memoria",
        title: "-Xmx não definido no standalone.conf",
        detail: "Não foi encontrado -Xmx no JAVA_OPTS. Sem limite explícito, o dimensionamento de memória fica imprevisível.",
        kbQuery: "propriedades do sistema via JAVA_OPTS",
      });
    }
  }

  // 3. Datasources (XML). O mesmo achado em vários datasources vira um só, com a lista.
  const dsLabel = (ds: ParsedConfig["datasources"][number]) => ds.poolName || ds.jndi || "(sem nome)";
  const names = (list: ParsedConfig["datasources"]) => list.map((d) => `"${dsLabel(d)}"`).join(", ");
  const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

  for (const ds of config.datasources) {
    const label = dsLabel(ds);
    if (!ds.connectionUrl) {
      add({
        id: `ds-no-url-${label}`,
        severity: "alta",
        category: "banco",
        title: `Datasource "${label}" sem connection-url`,
        detail: "O datasource não tem URL de conexão definida.",
        kbQuery: "configuração do banco de dados SQL Server Oracle",
      });
    }
    if (ds.minPoolSize != null && ds.maxPoolSize != null && ds.minPoolSize > ds.maxPoolSize) {
      add({
        id: `ds-pool-inverted-${label}`,
        severity: "alta",
        category: "banco",
        current: `${ds.minPoolSize} / ${ds.maxPoolSize}`,
        title: `Pool invertido no datasource "${label}"`,
        detail: `min-pool-size (${ds.minPoolSize}) é maior que max-pool-size (${ds.maxPoolSize}).`,
      });
    }
    // useSSL só aceita true/false/yes/no; "false?}" e afins vêm de expressão ${} mal fechada.
    const ssl = /[?&;]useSSL=([^&;]*)/i.exec(ds.connectionUrl)?.[1];
    if (ssl !== undefined && !/^(true|false|yes|no)$/i.test(ssl)) {
      add({
        id: `ds-ssl-malformed-${label}`,
        severity: "alta",
        category: "banco",
        current: `useSSL=${ssl}`,
        expected: "useSSL=true ou useSSL=false",
        title: `Valor inválido de useSSL no datasource "${label}"`,
        detail: "O driver só aceita true, false, yes ou no. Um valor como \"false?}\" costuma ser uma expressão ${...} mal fechada na URL.",
        reference: "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56890652125971",
        referenceTitle: "ANA - Erro ao importar dados para o Analytics (useSSL)",
      });
    }
  }

  // Pools da plataforma: recomendação de 300 para FluigDS e FluigDSRO.
  const smallPools = config.datasources.filter(
    (d) => (d.poolName === "FluigDS" || d.poolName === "FluigDSRO") && d.maxPoolSize != null && d.maxPoolSize < 300,
  );
  if (smallPools.length > 0) {
    add({
      id: "ds-small-pool",
      severity: "media",
      category: "desempenho",
      current: smallPools.map((d) => `${d.poolName} ${d.maxPoolSize}`).join(" · "),
      expected: "max-pool-size 300 (mín. 10)",
      title: `Pool de conexões da plataforma abaixo do recomendado`,
      detail: `${names(smallPools)} ${plural(smallPools.length, "está", "estão")} abaixo do máximo de 300 conexões indicado para homologação e produção. Pool pequeno faz requisições esperarem por conexão sob carga ("Could not open connection"). Em desenvolvimento, o padrão costuma bastar.`,
      reference: "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891272183955",
      referenceTitle: "CON - Como configurar o dimensionamento de pools dos datasources",
    });
  }

  const noSsl = config.datasources.filter((d) => /useSSL=false/i.test(d.connectionUrl));
  if (noSsl.length > 0) {
    add({
      id: "ds-nossl-all",
      severity: "baixa",
      category: "banco",
      current: "useSSL=false",
      title: `Conexão sem SSL em ${noSsl.length} ${plural(noSsl.length, "datasource", "datasources")}`,
      detail: `${names(noSsl)} ${plural(noSsl.length, "usa", "usam")} useSSL=false. Avalie se o tráfego com o banco deveria ser criptografado neste ambiente; a documentação recomenda SSL em produção.`,
    });
  }
  // MySQL 8 com useSSL=false exige allowPublicKeyRetrieval=true para autenticar por senha.
  const noPkr = config.datasources.filter(
    (d) => /^jdbc:mysql:/i.test(d.connectionUrl) && /useSSL=false/i.test(d.connectionUrl) && !/allowPublicKeyRetrieval=true/i.test(d.connectionUrl),
  );
  if (noPkr.length > 0) {
    add({
      id: "ds-mysql-pkr",
      severity: "baixa",
      category: "banco",
      current: "sem allowPublicKeyRetrieval",
      title: "MySQL sem allowPublicKeyRetrieval",
      detail: `${names(noPkr)}: com MySQL 8 e useSSL=false, o Fluig pode não iniciar com "Public Key Retrieval is not allowed". Se esse erro aparecer no log, o parâmetro resolve; sem SSL, ele expõe a senha a interceptação.`,
      reference: "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56889935062675",
      referenceTitle: "CON - Falha na inicialização do Fluig com MySQL (Public Key Retrieval is not allowed)",
    });
  }
  const superUsers = config.datasources.filter((d) => d.userName && /^(root|sa|admin|system)$/i.test(d.userName));
  if (superUsers.length > 0) {
    add({
      id: "ds-superuser-all",
      severity: "baixa",
      category: "banco",
      current: [...new Set(superUsers.map((d) => d.userName))].join(", "),
      title: "Datasource conecta com usuário privilegiado",
      detail: `${names(superUsers)} ${plural(superUsers.length, "usa", "usam")} um usuário administrador do banco. Por boa prática, use um usuário dedicado com permissões mínimas.`,
    });
  }
  const plainPass = config.datasources.filter((d) => d.hasPassword && !d.securityDomain);
  if (plainPass.length > 0) {
    add({
      id: "ds-plain-password",
      severity: "baixa",
      category: "https",
      title: `Senha do banco sem encriptação em ${plainPass.length} ${plural(plainPass.length, "datasource", "datasources")}`,
      detail: `${names(plainPass)} ${plural(plainPass.length, "guarda", "guardam")} a senha no próprio arquivo (<password>). A documentação recomenda encriptá-la com um security-domain.`,
      // A página da 2.0 aponta, no topo, a versão para 1.6 a 1.8.2.
      reference: "https://tdn.totvs.com/pages/viewpage.action?pageId=454434362",
      referenceTitle: "Encriptação de senha do banco de dados",
    });
  }
  const noValidation = config.datasources.filter((d) => d.hasValidation === false && d.enabled);
  if (noValidation.length > 0) {
    add({
      id: "ds-no-validation",
      severity: "baixa",
      category: "banco",
      title: `Datasource sem validação de conexão`,
      detail: `${names(noValidation)} não ${plural(noValidation.length, "tem", "têm")} valid-connection-checker. Depois de uma queda do banco, conexões mortas continuam no pool e a plataforma pode ficar indisponível até reiniciar.`,
      reference: "https://tdn.totvs.com/pages/viewpage.action?pageId=190515881",
      referenceTitle: "ARQ - A plataforma reinicia intermitentemente e fica indisponível",
    });
  }

  // 4. Loggers do Fluig desligados (explica "logs não aparecem")
  if (config.kind === "standalone" || config.kind === "domain") {
    const configured = new Map(config.loggers.map((l) => [l.category, l.level]));
    const off = FLUIG_LOG_CATEGORIES.filter((cat) => {
      const level = configured.get(cat);
      return level && /^(OFF|ERROR|FATAL)$/i.test(level);
    });
    if (off.length > 0) {
      add({
        id: "fluig-loggers-off",
        severity: "media",
        category: "logs",
        current: off.map((c) => `${c.split(".").pop()} ${configured.get(c)}`).join(" · "),
        expected: "INFO",
        title: "Logger de categoria do Fluig em nível alto demais",
        detail: `As categorias ${off.join(", ")} estão em nível que suprime INFO/WARN. Isso pode fazer parecer que "os logs não aparecem" para workflow, customização ou dataset.`,
        reference: "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891310009619",
        referenceTitle: "FDN - Logs de erro não estão aparecendo",
      });
    }
  }

  const f = config.facts;
  if (f) validateFacts(config, f, v2, add);

  return issues;
}

const LOG_SIZE_REF = {
  reference: "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891336103187",
  referenceTitle: "CON - Como diminuir o tamanho e quantidade do arquivo de log",
};
const TLS_REF_V2 = "https://tdn.totvs.com/pages/viewpage.action?pageId=286516627";
const TLS_REF_OLD = "https://tdn.totvs.com/pages/viewpage.action?pageId=941241730";
const TURBINAR = {
  reference: "https://tdn.totvs.com/display/fluig/10+dicas+para+turbinar+seu+TOTVS+Fluig+melhorando+desempenho+e+estabilidade",
  referenceTitle: "10 dicas para turbinar seu TOTVS Fluig",
};

/** Regras sobre memória, HTTPS, filas, rede e logs (dados de ConfigFacts). */
function validateFacts(config: ParsedConfig, f: ConfigFacts, v2: boolean | null, add: (i: ConfigIssue) => void) {
  const isServerXml = config.kind === "standalone" || config.kind === "domain";
  const tlsRef = v2 === false || config.kind === "domain" ? TLS_REF_OLD : TLS_REF_V2;

  // Memória: host.xml (<heap>) e standalone.conf (-Xmx). Recomendação do "10 dicas": 12g máx., 2g inicial, Metaspace 2g.
  if (config.kind === "host" || config.kind === "conf") {
    const max = parseMemory(f.heapMax);
    const initial = parseMemory(f.heapInitial);
    if (max != null && max < 4 * 2 ** 30) {
      add({
        id: "heap-low",
        severity: "media",
        category: "memoria",
        current: f.heapMax ?? undefined,
        expected: "4g a 12g",
        title: "Memória máxima da JVM baixa para homologação ou produção",
        detail: "O padrão do instalador (4g) atende desenvolvimento local. Em homologação e produção a documentação indica aumentar o máximo, até 12g, conforme a RAM do servidor.",
        ...TURBINAR,
      });
    }
    if (max != null && max > 12 * 2 ** 30) {
      add({
        id: "heap-above-12g",
        severity: "baixa",
        category: "memoria",
        current: f.heapMax ?? undefined,
        expected: "até 12g",
        title: "Memória máxima acima de 12g",
        detail: "Nos testes de performance do produto, acima de 12g não há ganho real. Passando desse ponto, o caminho indicado é crescer na horizontal (mais nós com balanceamento).",
        ...TURBINAR,
      });
    }
    if (initial != null && initial !== 2 * 2 ** 30) {
      add({
        id: "heap-initial-changed",
        severity: "baixa",
        category: "memoria",
        current: f.heapInitial ?? undefined,
        expected: "2g",
        title: "Memória inicial alterada",
        detail: "A documentação não recomenda alterar a memória inicial: a plataforma aloca conforme a demanda, até o máximo, e devolve quando o uso cai.",
        ...TURBINAR,
      });
    }
    const meta = parseMemory(f.maxMetaspace);
    if (meta != null && meta < 2 * 2 ** 30) {
      add({
        id: "metaspace-low",
        severity: "baixa",
        category: "memoria",
        current: f.maxMetaspace ?? undefined,
        expected: "2g",
        title: "MaxMetaspaceSize abaixo do recomendado",
        detail: "A recomendação é ampliar o MaxMetaspaceSize de 1024m para 2g.",
        ...TURBINAR,
      });
    }
    const debug = f.jvmOptions.filter((o) => /^-Xdebug$|^-Xrunjdwp|^-agentlib:jdwp/.test(o));
    if (debug.length > 0) {
      add({
        id: "jvm-debug-on",
        severity: "media",
        category: "desempenho",
        current: debug.join(" "),
        title: "Depuração remota da JVM ativa",
        detail: "As opções de debug (jdwp) estão ativas, fora de comentário. Elas abrem uma porta de depuração e pesam na execução; em produção devem ficar comentadas.",
        reference: "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891321235475",
        referenceTitle: "CON - Plataforma lenta para iniciar",
      });
    }
    if (f.jvmOptions.length > 0 && !f.jvmOptions.some((o) => /^-Dfile\.encoding=utf-?8$/i.test(o))) {
      add({
        id: "jvm-no-utf8",
        severity: "media",
        category: "desempenho",
        expected: "-Dfile.encoding=utf8",
        title: "JVM sem -Dfile.encoding=utf8",
        detail: "Sem a codificação UTF-8, nomes de arquivos e textos com acentos podem ficar corrompidos (publicação de documentos, sobretudo em Linux).",
        kbQuery: "caracteres especiais na publicação em ambiente Linux",
      });
    }
    const javaHome = f.confVariables?.JAVA_HOME;
    if (javaHome && f.confFormat === "bat" && javaHome.startsWith("/")) {
      add({
        id: "conf-javahome-linux-path",
        severity: "media",
        category: "versao",
        current: `JAVA_HOME=${javaHome}`,
        title: "JAVA_HOME com caminho de Linux em arquivo de Windows",
        detail: "O standalone.conf.bat é do Windows, mas o JAVA_HOME aponta para um caminho no formato Linux (começa com /). Se o serviço usar esse valor, a JVM não é encontrada. Confira se o arquivo veio do servidor certo.",
      });
    }
    if (javaHome && f.confFormat === "sh" && /^[A-Za-z]:\\|\\/.test(javaHome)) {
      add({
        id: "conf-javahome-windows-path",
        severity: "media",
        category: "versao",
        current: `JAVA_HOME=${javaHome}`,
        title: "JAVA_HOME com caminho de Windows em arquivo de Linux",
        detail: "O standalone.conf é do Linux, mas o JAVA_HOME tem caminho no formato Windows. Se o serviço usar esse valor, a JVM não é encontrada.",
      });
    }
    if (f.jvmOptions.includes("-Djsse.enableSNIExtension=false")) {
      add({
        id: "jvm-sni-off",
        severity: "baixa",
        category: "rede",
        current: "-Djsse.enableSNIExtension=false",
        title: "SNI desabilitado na JVM",
        detail: "Desabilitar o SNI é recomendado só como último recurso para integrações que não o aceitam: a integração com o Identity depende dele ativo.",
        reference: "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56867202361491",
        referenceTitle: "CON - Como desabilitar o SNI na plataforma",
      });
    }
  }

  if (!isServerXml) return;

  // Filas assíncronas: sugestão do "10 dicas" (50 e 60 no multi).
  const pool = (name: string) => f.ejbPools.find((p) => p.name === name)?.maxPoolSize ?? null;
  const ejbTargets: [string, string, number][] = [
    ["slsb-strict-max-pool", "slsb", 50],
    ["permission-ejb-pool", "permissão", 50],
    ["mdb-strict-max-pool", "mdb", 50],
    ["mdb-strict-multi-pool", "multi", 60],
  ];
  const lowEjb = ejbTargets.filter(([n, , min]) => {
    const v = pool(n);
    return v != null && v < min;
  });
  if (lowEjb.length > 0) {
    add({
      id: "ejb-pools-low",
      severity: "media",
      category: "desempenho",
      current: lowEjb.map(([n, l]) => `${l} ${pool(n)}`).join(" · "),
      expected: lowEjb.map(([, l, min]) => `${l} ${min}`).join(" · "),
      title: "Filas assíncronas abaixo da sugestão da documentação",
      detail: "Os strict-max-pool das filas assíncronas (EJB) estão abaixo da parametrização que, segundo a documentação, atende a maioria dos casos sem aumento relevante de recursos.",
      ...TURBINAR,
    });
  }

  // HTTPS
  const http = f.httpListeners[0];
  for (const l of f.httpsListeners) {
    const protos = (l.enabledProtocols ?? "").split(/[\s,]+/).filter(Boolean);
    if (protos.length > 0 && !protos.some((p) => /^TLSv1\.2$/i.test(p)) && protos.some((p) => /^TLSv1\.3$/i.test(p))) {
      add({
        id: `https-tls13-only-${l.name}`,
        severity: "alta",
        category: "https",
        current: `enabled-protocols="${l.enabledProtocols}"`,
        expected: 'enabled-protocols="TLSv1.2,TLSv1.3"',
        title: "HTTPS aceita só TLS 1.3",
        detail: 'Clientes sem TLS 1.3 não conseguem conectar ("Fluig can\'t be reached"). Servidores Windows anteriores ao 2022 não suportam TLS 1.3. Incluir TLSv1.2 resolve.',
        reference: "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891595317651",
        referenceTitle: "CON - Falha de acesso no Fluig após configurar HTTPS",
      });
    }
    const old = protos.filter((p) => /^(TLSv1|TLSv1\.1|SSLv3|SSLv2)$/i.test(p));
    if (old.length > 0) {
      add({
        id: `https-old-protocols-${l.name}`,
        severity: "media",
        category: "https",
        current: old.join(", "),
        expected: "TLSv1.2, TLSv1.3",
        title: "HTTPS com protocolos antigos habilitados",
        detail: "TLS 1.0/1.1 (e SSL) estão fora da compatibilidade moderna recomendada. Mantenha só os protocolos exigidos pela sua política de segurança.",
        reference: tlsRef,
        referenceTitle: "Configuração de níveis de segurança no HTTPS",
      });
    }
    if (l.maxPostSize == null) {
      add({
        id: `https-no-max-post-${l.name}`,
        severity: "media",
        category: "https",
        expected: `max-post-size="${http?.maxPostSize ?? 1073741824}"`,
        title: "https-listener sem max-post-size",
        detail: "Sem o atributo, o HTTPS fica com o limite padrão do servidor e uploads acima de 10 MB falham, mesmo com o http-listener configurado.",
        reference: "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56867200636307",
        referenceTitle: "CON - Upload de arquivo maior que 10mb quando o ambiente é HTTPS",
      });
    } else if (http?.maxPostSize != null && http.maxPostSize !== l.maxPostSize) {
      add({
        id: `https-post-size-diff-${l.name}`,
        severity: "baixa",
        category: "https",
        current: `http ${http.maxPostSize} · https ${l.maxPostSize}`,
        title: "Limite de upload diferente entre HTTP e HTTPS",
        detail: "O max-post-size do http-listener e do https-listener são diferentes: o mesmo upload pode funcionar por um protocolo e falhar (413) pelo outro.",
        reference: "https://tdn.totvs.com/display/fluig/Como+aumentar+o+limite+de+upload+da+plataforma",
        referenceTitle: "Como aumentar o limite de upload da plataforma",
      });
    }
  }
  if (f.corsAllowOrigin === "*") {
    add({
      id: "cors-any-origin",
      severity: "baixa",
      category: "https",
      current: 'Access-Control-Allow-Origin="*"',
      title: "CORS aceita qualquer origem",
      detail: "O header Access-Control-Allow-Origin está como \"*\" (padrão). Para impedir acesso a partir de outras origens, restrinja ao endereço do próprio Fluig.",
      reference: "https://tdn.totvs.com/pages/viewpage.action?pageId=621778238",
      referenceTitle: "CORS (Cross-origin Resource Sharing)",
    });
  }

  // Rede e integrações
  if (f.wsdlHost && f.wsdlHost !== "jbossws.undefined.host" && /^\d{1,3}(\.\d{1,3}){3}$/.test(f.wsdlHost)) {
    add({
      id: "wsdl-host-fixed-ip",
      severity: "media",
      category: "rede",
      current: f.wsdlHost,
      expected: "jbossws.undefined.host",
      title: "wsdl-host com IP fixo",
      detail: "Os WSDLs publicados levam esse IP: chamadas por IP externo, outro IP interno ou HTTPS deixam de funcionar. Com jbossws.undefined.host, o endereço vem da própria requisição.",
      reference: "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891321500563",
      referenceTitle: "CON - Chamada de webservice não está funcionando com IP externo, interno ou HTTPS",
    });
  }
  if (f.httpsListeners.length > 0 && f.wsdlHost === "jbossws.undefined.host" && f.wsdlUriScheme == null) {
    add({
      id: "wsdl-no-https-scheme",
      severity: "baixa",
      category: "rede",
      expected: "<wsdl-uri-scheme>https</wsdl-uri-scheme>",
      title: "HTTPS na plataforma sem wsdl-uri-scheme",
      detail: "Com HTTPS, a documentação indica informar wsdl-uri-scheme e wsdl-secure-port para os WSDLs saírem com o endereço https.",
      reference: "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891321500563",
      referenceTitle: "CON - Chamada de webservice não está funcionando com IP externo, interno ou HTTPS",
    });
  }
  if (http && !http.proxyAddressForwarding) {
    // Sem https-listener, o HTTPS (quando existe) termina no proxy reverso ou balanceador: é o caso
    // da seção "Configuração para acessar a plataforma via mobile/OAuth" dos artigos de proxy e HTTPS.
    const httpsAtProxy = f.httpsListeners.length === 0;
    add(
      httpsAtProxy
        ? {
            id: "http-no-proxy-forwarding",
            severity: "media",
            category: "https",
            current: `<http-listener name="${http.name}"> sem proxy-address-forwarding`,
            expected: 'proxy-address-forwarding="true"',
            title: "HTTPS pelo proxy sem proxy-address-forwarding",
            detail:
              "Com o HTTPS no proxy reverso ou no balanceador (a plataforma só tem http-listener), a documentação manda incluir proxy-address-forwarding=\"true\" no http-listener, para a requisição chegar ao conector HTTP com o mesmo protocolo em que foi originada. Sem isso, o acesso pelo app mobile e por OAuth pode falhar e a plataforma enxerga o IP do proxy no lugar do usuário. Se o ambiente não usa HTTPS nem proxy, pode ignorar.",
            reference: "https://tdn.totvs.com/pages/viewpage.action?pageId=877162376",
            referenceTitle: "Configuração de proxy reverso Apache (acesso via mobile/OAuth)",
            alsoSee: [
              { title: "Configuração HTTPS da plataforma", url: "https://tdn.totvs.com/pages/viewpage.action?pageId=354472893" },
              { title: "Configuração de proxy reverso NGINX com HTTPS", url: "https://tdn.totvs.com/pages/viewpage.action?pageId=736971727" },
            ],
          }
        : {
            id: "http-no-proxy-forwarding",
            severity: "baixa",
            category: "rede",
            expected: 'proxy-address-forwarding="true"',
            title: "http-listener sem proxy-address-forwarding",
            detail: "Atrás de proxy reverso ou balanceador, sem esse atributo a plataforma enxerga o IP do proxy em vez do IP do usuário (logs e auditoria). Sem proxy, pode ignorar.",
            reference: "https://tdn.totvs.com/display/fluig/Proxy+reverso",
            referenceTitle: "Proxy reverso",
          },
    );
  }
  const prop = (name: string) => f.systemProperties.find((p) => p.name === name)?.value;
  if (prop("http.proxyHost") && !prop("https.proxyHost")) {
    add({
      id: "proxy-no-https",
      severity: "baixa",
      category: "rede",
      current: `http.proxyHost=${prop("http.proxyHost")}`,
      expected: "https.proxyHost e https.proxyPort",
      title: "Proxy de saída configurado só para HTTP",
      detail: "Há http.proxyHost sem https.proxyHost: chamadas HTTPS externas (Push, SMS, integrações) não passam pelo proxy e podem ser bloqueadas.",
      reference: "https://tdn.totvs.com/display/fluig/Como+configurar+a+plataforma+para+passar+por+um+Proxy",
      referenceTitle: "Como configurar a plataforma para passar por um Proxy",
    });
  }

  // Tempo de transação (padrão 300 s)
  if (f.transactionTimeout != null && f.transactionTimeout !== 300) {
    add({
      id: "tx-timeout-changed",
      severity: f.transactionTimeout < 120 || f.transactionTimeout > 1800 ? "media" : "baixa",
      category: "desempenho",
      current: `${f.transactionTimeout} s`,
      expected: "300 s (padrão)",
      title: "Tempo de transação diferente do padrão",
      detail: "Um tempo muito baixo aborta processos, datasets e atividades de serviço longos; muito alto segura conexões e threads por mais tempo. A documentação pede testar em homologação antes.",
      reference: "https://tdn.totvs.com/pages/viewpage.action?pageId=258277613",
      referenceTitle: "Configuração do tempo de transação",
    });
  }

  // Logs
  const file = f.logHandlers.find((h) => h.name === "FILE");
  if (file?.rotation === "periodic") {
    add({
      id: "log-daily-rotation",
      severity: "baixa",
      category: "logs",
      current: file.suffix?.includes("HH") ? "um arquivo por hora" : "um arquivo por dia",
      expected: "size-rotating-file-handler 5120k × 20",
      title: "server.log sem limite de tamanho",
      detail: "O server.log é rotacionado por período, sem limite de tamanho: em ambiente movimentado um único arquivo passa de vários GB. A rotação por tamanho mantém 20 arquivos de 5 MB.",
      ...LOG_SIZE_REF,
    });
  }
  for (const h of f.logHandlers.filter((x) => x.rotation === "size" && x.enabled)) {
    const size = parseMemory(h.rotateSize);
    if ((size != null && size < 5120 * 1024) || (h.maxBackupIndex != null && h.maxBackupIndex < 20)) {
      add({
        id: `log-size-too-small-${h.name}`,
        severity: "media",
        category: "logs",
        current: `${h.rotateSize ?? "?"} × ${h.maxBackupIndex ?? "?"}`,
        expected: "≥ 5120k × ≥ 20",
        title: `Rotação do log "${h.file ?? h.name}" abaixo do mínimo`,
        detail: "O artigo determina que rotate-size nunca seja inferior a 5120k e max-backup-index nunca inferior a 20: abaixo disso, o histórico some rápido demais para investigar um problema.",
        ...LOG_SIZE_REF,
      });
    }
  }
  const verbose = /^(DEBUG|TRACE|ALL|FINEST|FINER)$/i;
  const verboseWhere = [
    file?.level && verbose.test(file.level) ? `handler FILE ${file.level}` : null,
    config.rootLoggerLevel && verbose.test(config.rootLoggerLevel) ? `root-logger ${config.rootLoggerLevel}` : null,
  ].filter(Boolean) as string[];
  if (verboseWhere.length > 0) {
    add({
      id: "log-debug-on",
      severity: "media",
      category: "logs",
      current: verboseWhere.join(" · "),
      expected: "INFO",
      title: "Log em modo DEBUG",
      detail: "Com DEBUG, todas as classes com.totvs e com.datasul passam a logar em detalhe: o server.log e o chrono.log crescem muito. Use só de forma pontual e temporária.",
      reference: "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56867160955155",
      referenceTitle: "CON - Como habilitar log no modo DEBUG",
    });
  }
}

/**
 * Regras entre arquivos de uma mesma análise (par domain/host, mistura de versões, HTTPS × conf).
 * Recebe os arquivos já interpretados; pura.
 */
export function validateConfigSet(files: { fileName: string; parsed: ParsedConfig }[]): ConfigIssue[] {
  const issues: ConfigIssue[] = [];
  const kinds = new Set(files.map((f) => f.parsed.kind));
  if (kinds.has("domain") && !kinds.has("host") && !kinds.has("conf")) {
    issues.push({
      id: "set-domain-without-host",
      severity: "baixa",
      category: "versao",
      title: "domain.xml sem o host.xml",
      detail: "A memória da JVM fica no host.xml (ou no standalone.conf / standalone.conf.bat). Envie um deles para validar memória, Metaspace e opções da JVM.",
    });
  }
  if (kinds.has("host") && !kinds.has("domain")) {
    issues.push({
      id: "set-host-without-domain",
      severity: "baixa",
      category: "versao",
      title: "host.xml sem o domain.xml",
      detail: "Datasources, HTTPS, filas e logs ficam no domain.xml. Envie também o domain.xml para a validação completa.",
    });
  }
  if (kinds.has("standalone") && !kinds.has("conf")) {
    issues.push({
      id: "set-standalone-without-conf",
      severity: "baixa",
      category: "versao",
      title: "standalone.xml sem o standalone.conf",
      detail: "A partir da 2.0, a memória da JVM fica no standalone.conf (ou standalone.conf.bat no Windows). Envie também esse arquivo para validar memória e opções da JVM.",
    });
  }
  if (kinds.has("standalone") && (kinds.has("domain") || kinds.has("host"))) {
    issues.push({
      id: "set-mixed-versions",
      severity: "media",
      category: "versao",
      title: "Arquivos de versões diferentes na mesma análise",
      detail: "standalone.xml é da 2.0 em diante e domain.xml/host.xml são até a 1.8.2. Confira se todos vêm do mesmo ambiente.",
    });
  }
  // host.xml com ${env.FLUIG_SERVER_MEMORY_MAX:4g} e o conf definindo a variável com outro valor.
  const host = files.find((f) => f.parsed.kind === "host");
  const confVars = files.find((f) => f.parsed.kind === "conf")?.parsed.facts?.confVariables;
  if (host?.parsed.facts?.heapVars && confVars) {
    const hf = host.parsed.facts;
    for (const [which, vars, fileValue] of [
      ["máxima", hf.heapVars!.max, hf.heapMax],
      ["inicial", hf.heapVars!.initial, hf.heapInitial],
    ] as const) {
      const v = vars.map((x) => x.replace(/^env\./, "")).find((x) => confVars[x] !== undefined);
      if (v && confVars[v] !== fileValue) {
        issues.push({
          id: `set-heap-env-${which === "máxima" ? "max" : "initial"}`,
          severity: "baixa",
          category: "memoria",
          current: `host.xml ${fileValue ?? "?"} · conf ${v}=${confVars[v]}`,
          title: `Memória ${which}: o host.xml e o standalone.conf divergem`,
          detail: `O host.xml usa \${env.${v}:${fileValue ?? ""}}: o padrão ${fileValue} só vale se a variável ${v} não existir. O standalone.conf define ${v}=${confVars[v]}; se essa variável chegar ao serviço, é esse o valor usado.`,
        });
      }
    }
  }
  const withHttps = files.find((f) => (f.parsed.facts?.httpsListeners.length ?? 0) > 0 && f.parsed.kind === "standalone");
  const conf = files.find((f) => f.parsed.kind === "conf");
  if (withHttps && conf?.parsed.facts && !conf.parsed.facts.jvmOptions.some((o) => /^-Djdk\.tls\.ephemeralDHKeySize=2048$/.test(o))) {
    issues.push({
      id: "set-https-no-dh2048",
      severity: "baixa",
      category: "https",
      expected: "-Djdk.tls.ephemeralDHKeySize=2048",
      title: "HTTPS na plataforma sem chave DH de 2048 bits",
      detail: "Com HTTPS configurado no standalone.xml, a compatibilidade moderna pede -Djdk.tls.ephemeralDHKeySize=2048 no JAVA_OPTS do standalone.conf.",
      reference: TLS_REF_V2,
      referenceTitle: "Configuração de níveis de segurança no HTTPS",
    });
  }
  return issues;
}
