/**
 * Análise do relatório de estatísticas do Fluig (GET /monitoring/api/v1/statistics/report).
 *
 * Função pura: recebe o JSON bruto e devolve métricas derivadas + alertas por regra.
 * O formato varia conforme versão e banco (ex.: DATABASE_SIZE pode vir com "error"), então o
 * leitor é tolerante: campo ausente ou fora do formato vira "não informado", nunca exceção.
 * Só aponta FATOS observáveis; não conclui causa.
 */

import * as z from "zod";
import type { Severity } from "@/modules/support/known-issues";
import { formatBytes, formatInt, formatPct, formatUptime } from "./format";

export type Artifact = { name: string; md5: string };

export type Gauge = {
  id: "old-gen" | "heap" | "metaspace" | "server-memory" | "disk";
  label: string;
  used: number;
  max: number;
  /** 0..100 */
  pct: number;
  /** Maior uso desde que a JVM subiu (peakUsage do relatório), quando o Fluig informa. */
  peak?: number | null;
};

export type PoolInfo = {
  name: string;
  maxPoolSize: number | null;
  minPoolSize: number | null;
  active: number | null;
  created: number | null;
  maxUsed: number | null;
  available: number | null;
};

export type MonitoringAlert = {
  id: string;
  severity: Severity;
  title: string;
  detail: string;
};

export type MonitoringStatus = "ok" | "atencao" | "critico";

/** Resultado do GET /healthCheck (liveness; o Fluig responde 200 com corpo vazio quando está de pé). */
export type HealthProbe = { ok: boolean; status: number | null; durationMs: number; error?: string };

/** Uma linha de /license/api/v1/licenses (por tenant). */
export type LicenseItem = {
  tenantId: number | null;
  activeUsers: number | null;
  total: number | null;
  remaining: number | null;
};

/** Estado de um serviço de apoio do Fluig (GET /environment/api/v2/monitors). */
export type ServiceMonitor = {
  /** Chave do monitor (ex.: SOLR_SERVER_AVAILABILITY). */
  key: string;
  label: string;
  /** ok = respondendo; falha = indisponível; nao-monitorado = o Fluig não monitora/configura este serviço. */
  status: "ok" | "falha" | "nao-monitorado";
  /** Taxa de sucesso (0 a 100) das verificações, quando o Fluig informa. */
  successRate: number | null;
  /** Severidade do alerta quando em falha. */
  impact: Severity;
  /** O que a falha deste serviço afeta, em linguagem de suporte. */
  effect: string;
};

const SERVICE_INFO: Record<string, { label: string; impact: Severity; effect: string }> = {
  SOLR_SERVER_AVAILABILITY: {
    label: "Solr (busca e indexação)",
    impact: "media",
    effect: "Busca global, indexação de documentos e pesquisas ficam indisponíveis ou desatualizadas.",
  },
  LICENSE_SERVER_AVAILABILITY: {
    label: "Servidor de licenças",
    impact: "media",
    effect: "Sem o servidor de licenças o Fluig pode negar acessos ou operar em modo limitado.",
  },
  MAIL_SERVER_AVAILABILITY: {
    label: "Servidor de e-mail (SMTP)",
    impact: "baixa",
    effect: "Notificações e e-mails de processos não são enviados.",
  },
  REAL_TIME_AVAILABILITY: {
    label: "Tempo real (notificações)",
    impact: "baixa",
    effect: "Notificações instantâneas e chat em tempo real não funcionam.",
  },
  OPEN_OFFICE_AVAILABILITY: {
    label: "OpenOffice (conversão)",
    impact: "baixa",
    effect: "Conversão de documentos para visualização pode falhar.",
  },
  VIEWER_AVAILABILITY: { label: "Viewer de documentos", impact: "baixa", effect: "Visualização de documentos no navegador pode falhar." },
  ANALYTICS_AVAIABILITY: { label: "Analytics", impact: "baixa", effect: "Indicadores e relatórios do Analytics ficam indisponíveis." },
  MS_OFFICE_AVAILABILITY: { label: "MS Office (conversão)", impact: "baixa", effect: "Conversão de arquivos do Office pode falhar." },
  CACHE_AVAIABILITY: { label: "Cache (Memcached/Redis)", impact: "media", effect: "Cache do Fluig indisponível: pode aumentar carga no banco e lentidão geral." },
};

/** Lê { items: [{ name, status, sucessRate }] } de /environment/api/v2/monitors; formato inesperado vira lista vazia. */
export function readMonitors(raw: unknown): ServiceMonitor[] {
  const items = isObj(raw) && Array.isArray(raw.items) ? raw.items : [];
  const out: ServiceMonitor[] = [];
  for (const it of items) {
    const o = obj(it);
    const key = str(o.name);
    if (!key) continue;
    const info = SERVICE_INFO[key] ?? { label: key, impact: "baixa" as Severity, effect: "Serviço de apoio do Fluig." };
    const status = (str(o.status) ?? "").toUpperCase();
    out.push({
      key,
      label: info.label,
      status: status === "OK" ? "ok" : status === "FAILURE" ? "falha" : "nao-monitorado",
      successRate: num(o.sucessRate),
      impact: info.impact,
      effect: info.effect,
    });
  }
  return out;
}

/** Dados opcionais coletados junto do relatório. */
export type ReportExtras = {
  /** JSON bruto de /environment/api/v2/monitors, quando disponível. */
  monitors?: unknown;
  /** Motivo de os monitores não terem sido lidos. */
  monitorsError?: string | null;
  /** JSON bruto de /license/api/v1/licenses, quando disponível. */
  license?: unknown;
  /** Motivo de a licença não ter sido lida (ex.: sem permissão). */
  licenseError?: string | null;
  health?: HealthProbe | null;
  /** Nó do cluster que atendeu a coleta (sufixo do JSESSIONID), quando há. */
  clusterNode?: string | null;
};

export type MonitoringSnapshot = {
  /** epoch ms da coleta. */
  collectedAt: number;
  status: MonitoringStatus;
  alerts: MonitoringAlert[];
  gauges: Gauge[];
  /** Memória da JVM em uso: heap inteiro e áreas fora do heap (metaspace, code cache...). */
  jvm: { heapUsed: number | null; nonHeapUsed: number | null };
  /** Nó do cluster que atendeu a coleta (sufixo do JSESSIONID). Null em ambiente sem cluster. */
  clusterNode: string | null;
  connectedUsers: number | null;
  runtime: { startedAt: number | null; uptimeMs: number | null; systemUptimeSec: number | null };
  threads: { count: number | null; peak: number | null; daemon: number | null; totalStarted: number | null };
  database: {
    name: string | null;
    version: string | null;
    driver: string | null;
    driverVersion: string | null;
    sizeError: string | null;
    /** Tráfego de rede do banco (bytes enviados/recebidos). Só MySQL; null nos demais. */
    traffic: { sent: number | null; received: number | null } | null;
    /** Configuração do cache: "LOCAL_MAP" = cache local (sem servidor externo). */
    cacheConfig: string | null;
  };
  os: {
    cores: number | null;
    arch: string | null;
    memTotal: number | null;
    memFree: number | null;
    diskTotal: number | null;
    diskFree: number | null;
    logSize: number | null;
    tempSize: number | null;
    heapMax: number | null;
    /** Partições de disco do servidor (ROOT_FILE_SYSTEMS). */
    fileSystems: { path: string; total: number; free: number }[];
  };
  /** Conversor interno de documentos (EXTERNAL_CONVERTER). */
  externalConverter: "ok" | "falha" | null;
  pools: PoolInfo[];
  /** true quando todos os pools vieram zerados (estatística de pool provavelmente desligada). */
  poolStatsOff: boolean;
  artifacts: { apps: Artifact[]; core: Artifact[]; system: Artifact[] };
  licenses: LicenseItem[];
  licenseError: string | null;
  health: HealthProbe | null;
  /** Serviços de apoio (Solr, e-mail, licenças...). Vazio se o ambiente não expõe a API. */
  services: ServiceMonitor[];
  servicesError: string | null;
};

/**
 * Nó do cluster a partir do cabeçalho Cookie da sessão: o WildFly acrescenta o jvmRoute ao
 * JSESSIONID ("abc123.node1"). Sem sufixo (instância única) devolve null.
 */
export function clusterNodeFromCookie(cookie: string | null | undefined): string | null {
  const m = /(?:^|;\s*)JSESSIONID=([^;]+)/i.exec(cookie ?? "");
  if (!m) return null;
  const value = m[1].trim();
  const dot = value.indexOf(".");
  if (dot < 0) return null;
  const node = value.slice(dot + 1).trim();
  // Só caracteres seguros: o valor vai para a tela e para o banco.
  return /^[\w.-]{1,64}$/.test(node) ? node : null;
}

/* ------------------------------ leitura tolerante ------------------------------ */

type Obj = Record<string, unknown>;

const ReportSchema = z.record(z.string(), z.unknown());

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const obj = (v: unknown): Obj => (isObj(v) ? v : {});

function num(v: unknown): number | null {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

function artifactList(v: unknown): Artifact[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((item) => {
    const o = obj(item);
    const name = str(o.name);
    return name ? [{ name, md5: str(o.md5) ?? "" }] : [];
  });
}

function gauge(id: Gauge["id"], label: string, used: number | null, max: number | null, peak: number | null = null): Gauge | null {
  if (used === null || max === null || max <= 0) return null;
  return { id, label, used, max, pct: Math.min(100, Math.max(0, (used / max) * 100)), peak };
}

/** Procura uma região de memória (ex.: "G1 Old Gen") no bloco DETAILED_MEMORY. */
function memoryRegion(detailed: Obj, match: RegExp): { used: number | null; max: number | null; peak: number | null } | null {
  for (const [key, value] of Object.entries(detailed)) {
    if (!match.test(key)) continue;
    const usage = obj(obj(value).usage);
    const max = num(usage.max);
    return { used: num(usage.used), max: max !== null && max > 0 ? max : null, peak: num(obj(obj(value).peakUsage).used) };
  }
  return null;
}

/** Lê /license/api/v1/licenses ({ items: [...] }); formato fora do esperado vira lista vazia. */
function readLicenses(raw: unknown): LicenseItem[] {
  const items = obj(raw).items;
  if (!Array.isArray(items)) return [];
  return items.map((it) => {
    const o = obj(it);
    return {
      tenantId: num(o.tenantId),
      activeUsers: num(o.activeUsers),
      total: num(o.totalLicenses),
      remaining: num(o.remainingLicenses),
    };
  });
}

/* ---------------------------------- limiares ---------------------------------- */

const MEM_WARN_PCT = 80;
const MEM_HIGH_PCT = 90;
const DISK_FREE_WARN_PCT = 20;
const DISK_FREE_HIGH_PCT = 10;
const SERVER_MEM_FREE_WARN_PCT = 10;
const POOL_WARN_PCT = 70;
const POOL_HIGH_PCT = 90;
const LOG_DIR_WARN_BYTES = 20 * 1024 ** 3;
const RECENT_RESTART_MS = 30 * 60_000;
const HEALTH_SLOW_MS = 2000;

const RANK: Record<Severity, number> = { alta: 0, media: 1, baixa: 2 };

/**
 * Interpreta o relatório. `now` é injetável para testes determinísticos.
 * Lança só se o JSON não for um objeto (nesse caso a resposta não é o relatório).
 */
export function analyzeReport(raw: unknown, now: number = Date.now(), extras: ReportExtras = {}): MonitoringSnapshot {
  const root = ReportSchema.parse(raw);
  const alerts: MonitoringAlert[] = [];
  const add = (a: MonitoringAlert) => alerts.push(a);

  const osInfo = obj(root.OPERATION_SYSTEM);
  const detailed = obj(root.DETAILED_MEMORY);
  const memory = obj(root.MEMORY);
  const runtime = obj(root.RUNTIME);
  const threading = obj(root.THREADING);
  const db = obj(root.DATABASE_INFO);
  const dbSize = obj(root.DATABASE_SIZE);
  const dbTraffic = obj(root.DATABASE_TRAFFIC);
  const cacheConfig = obj(root.CACHE_CONFIGURATION);
  const extConverter = obj(root.EXTERNAL_CONVERTER);

  const heapMax = num(osInfo["heap-max-size"]);
  const memTotal = num(osInfo["server-memory-size"]);
  const memFree = num(osInfo["server-memory-free"]);
  const diskTotal = num(osInfo["server-hd-space"]);
  const diskFree = num(osInfo["server-hd-space-free"]);
  const logSize = num(osInfo["server-log-size"]);
  const connectedUsers = num(obj(root.CONNECTED_USERS).connectedUsers);

  /* medidores */
  const oldGen = memoryRegion(detailed, /old gen|tenured/i);
  const meta = memoryRegion(detailed, /^metaspace$/i);
  const gauges = [
    gauge("old-gen", "Heap (Old Gen)", oldGen?.used ?? null, oldGen?.max ?? null, oldGen?.peak ?? null),
    gauge("heap", "Heap total", num(memory["heap-memory-usage"]), heapMax),
    gauge("metaspace", "Metaspace", meta?.used ?? null, meta?.max ?? null, meta?.peak ?? null),
    gauge(
      "server-memory",
      "Memória do servidor",
      memTotal !== null && memFree !== null ? memTotal - memFree : null,
      memTotal,
    ),
    gauge("disk", "Disco", diskTotal !== null && diskFree !== null ? diskTotal - diskFree : null, diskTotal),
  ].filter((g): g is Gauge => g !== null);

  /* memória da JVM */
  for (const g of gauges) {
    if (g.id !== "old-gen" && g.id !== "metaspace") continue;
    if (g.pct < MEM_WARN_PCT) continue;
    add({
      id: `mem-${g.id}`,
      severity: g.pct >= MEM_HIGH_PCT ? "alta" : "media",
      title: `${g.label} em ${formatPct(g.pct)}`,
      detail: `${formatBytes(g.used)} de ${formatBytes(g.max)}. Perto do limite aumenta o risco de OutOfMemoryError e de pausas longas de GC; confira -Xmx e MaxMetaspaceSize no standalone.conf.`,
    });
  }

  /* pico da JVM: o heap pode ter chegado perto do limite entre uma coleta e outra */
  const oldGenGauge = gauges.find((g) => g.id === "old-gen");
  if (oldGenGauge?.peak && oldGenGauge.pct < MEM_HIGH_PCT) {
    const peakPct = (oldGenGauge.peak / oldGenGauge.max) * 100;
    if (peakPct >= MEM_HIGH_PCT) {
      const up = num(runtime.uptime);
      add({
        id: "mem-old-gen-peak",
        severity: "media",
        title: `Old Gen já chegou a ${formatPct(peakPct)} desde que o Fluig subiu`,
        detail: `Pico de ${formatBytes(oldGenGauge.peak)} de ${formatBytes(oldGenGauge.max)}${up !== null ? ` (Fluig no ar há ${formatUptime(up)})` : ""}; agora está em ${formatPct(oldGenGauge.pct)}. Houve pressão de memória fora das coletas: veja a Linha do tempo e o server.log do período.`,
      });
    }
  }

  /* memória do servidor */
  if (memTotal !== null && memFree !== null && memTotal > 0) {
    const freePct = (memFree / memTotal) * 100;
    if (freePct < SERVER_MEM_FREE_WARN_PCT) {
      add({
        id: "server-memory-low",
        severity: "media",
        title: `Pouca memória livre no servidor (${formatPct(freePct)})`,
        detail: `${formatBytes(memFree)} livres de ${formatBytes(memTotal)}. Sem folga, o sistema operacional pode paginar ou encerrar processos.`,
      });
    }
  }

  /* disco */
  if (diskTotal !== null && diskFree !== null && diskTotal > 0) {
    const freePct = (diskFree / diskTotal) * 100;
    if (freePct < DISK_FREE_WARN_PCT) {
      add({
        id: "disk-low",
        severity: freePct < DISK_FREE_HIGH_PCT ? "alta" : "media",
        title: `Pouco espaço livre em disco (${formatPct(freePct)})`,
        detail: `${formatBytes(diskFree)} livres de ${formatBytes(diskTotal)}. Disco cheio impede gravação de logs, volumes e índices.`,
      });
    }
  }

  /* diretório de logs */
  if (logSize !== null && logSize >= LOG_DIR_WARN_BYTES) {
    const ofDisk = diskTotal ? ` (${formatPct((logSize / diskTotal) * 100)} do disco monitorado)` : "";
    const biggerThanFree = diskFree !== null && logSize >= diskFree;
    const lowFree = diskTotal && diskFree !== null ? (diskFree / diskTotal) * 100 < DISK_FREE_WARN_PCT : false;
    add({
      id: "log-dir-large",
      severity: biggerThanFree && lowFree ? "alta" : "media",
      title: `Diretório de logs com ${formatBytes(logSize)}`,
      detail: `O volume de logs${ofDisk}${biggerThanFree && diskFree !== null ? `, maior que o espaço livre atual (${formatBytes(diskFree)})` : ""}. Se estiver no mesmo disco, avalie rotação/limpeza dos arquivos antigos.`,
    });
  }

  /* pools de conexão */
  const pools: PoolInfo[] = Object.entries(root)
    .filter(([key]) => key.startsWith("DATA_SOURCE_"))
    .map(([key, value]) => {
      const p = obj(value);
      return {
        name: key.replace(/^DATA_SOURCE_/, ""),
        maxPoolSize: num(p["max-pool-size"]),
        minPoolSize: num(p["min-pool-size"]),
        active: num(p["active-count"]),
        created: num(p["created-count"]),
        maxUsed: num(p["max-used-count"]),
        available: num(p["available-count"]),
      };
    });

  const poolStatsOff =
    pools.length > 0 && pools.every((p) => (p.active ?? 0) === 0 && (p.created ?? 0) === 0 && (p.maxUsed ?? 0) === 0);

  if (poolStatsOff && (connectedUsers ?? 0) > 0) {
    add({
      id: "pool-stats-off",
      severity: "baixa",
      title: "Estatísticas dos pools de conexão zeradas",
      detail: `Há ${formatInt(connectedUsers ?? 0)} sessões ativas, mas todos os pools mostram 0 conexões ativas, criadas e no pico. Parece estatística de pool desligada (statistics-enabled no datasource), não pool ocioso; sem ela não dá para ver esgotamento de conexões por aqui.`,
    });
  } else {
    for (const p of pools) {
      if (!p.maxPoolSize || p.active === null) continue;
      const usage = (p.active / p.maxPoolSize) * 100;
      const peak = p.maxUsed !== null ? (p.maxUsed / p.maxPoolSize) * 100 : 0;
      if (usage >= POOL_WARN_PCT) {
        add({
          id: `pool-${p.name}`,
          severity: usage >= POOL_HIGH_PCT ? "alta" : "media",
          title: `Pool ${p.name} com ${formatPct(usage)} em uso`,
          detail: `${p.active} de ${p.maxPoolSize} conexões ativas. Pool no limite gera espera por conexão e erros "Could not open connection".`,
        });
      } else if (peak >= POOL_HIGH_PCT) {
        add({
          id: `pool-peak-${p.name}`,
          severity: "media",
          title: `Pool ${p.name} chegou a ${formatPct(peak)} no pico`,
          detail: `Pico de ${p.maxUsed} de ${p.maxPoolSize} conexões. Em carga maior o pool pode esgotar; avalie o max-pool-size.`,
        });
      }
    }
  }

  /* banco */
  const sizeError = str(dbSize.error);
  if (sizeError) {
    add({
      id: "db-size-error",
      severity: "baixa",
      title: "Tamanho do banco indisponível",
      detail: `O monitor não conseguiu ler o tamanho do banco: ${sizeError.replace(/\s+/g, " ")}. Costuma ser falta de permissão do usuário do banco na view consultada.`,
    });
  }

  /* reinício recente */
  const uptimeMs = num(runtime.uptime);
  if (uptimeMs !== null && uptimeMs < RECENT_RESTART_MS) {
    add({
      id: "recent-restart",
      severity: "baixa",
      title: "Serviço reiniciado recentemente",
      detail: `Ativo há ${formatUptime(uptimeMs)}. Se não foi um restart planejado, investigue o motivo na aba Análise de logs.`,
    });
  }

  /* licenças */
  const licenses = readLicenses(extras.license);
  for (const l of licenses) {
    if (l.total === null || l.remaining === null) continue;
    const who = licenses.length > 1 && l.tenantId !== null ? ` (tenant ${l.tenantId})` : "";
    if (l.remaining < 0) {
      add({
        id: `license-over-${l.tenantId ?? 0}`,
        severity: "media",
        title: `Usuários ativos acima das licenças${who}`,
        detail: l.total === 0
          ? `${formatInt(l.activeUsers ?? 0)} usuários ativos e nenhuma licença cadastrada (total 0). Em ambiente de produção isso indica licenciamento não aplicado; em QA/desenvolvimento costuma ser esperado.`
          : `${formatInt(l.activeUsers ?? 0)} usuários ativos para ${formatInt(l.total)} licenças (excedente de ${formatInt(-l.remaining)}).`,
      });
    } else if (l.total > 0 && l.remaining / l.total < 0.1) {
      add({
        id: `license-low-${l.tenantId ?? 0}`,
        severity: "baixa",
        title: `Poucas licenças restantes${who}`,
        detail: `Restam ${formatInt(l.remaining)} de ${formatInt(l.total)} licenças (${formatPct((l.remaining / l.total) * 100)}).`,
      });
    }
  }

  /* conversor externo de documentos */
  const extConverterStatus = str(extConverter.status)?.toUpperCase() ?? null;
  const externalConverter: MonitoringSnapshot["externalConverter"] =
    extConverterStatus === "OK" ? "ok" : extConverterStatus === "FAILURE" ? "falha" : null;
  if (externalConverter === "falha") {
    add({
      id: "ext-converter",
      severity: "baixa",
      title: "Conversor interno de documentos indisponível",
      detail: "O EXTERNAL_CONVERTER retornou FAILURE. Conversão e visualização de documentos no portal podem falhar.",
    });
  }

  /* partições de disco (ROOT_FILE_SYSTEMS) */
  const rootFsSrc = root.ROOT_FILE_SYSTEMS;
  const fileSystems: { path: string; total: number; free: number }[] = [];
  if (Array.isArray(rootFsSrc)) {
    for (const item of rootFsSrc) {
      const o = obj(item);
      const path = str(o.name) ?? str(o.path);
      const total = num(o["total-space"]) ?? num(o.total);
      const free = num(o["usable-space"]) ?? num(o["free-space"]) ?? num(o.free);
      if (path && total !== null && free !== null) fileSystems.push({ path, total, free });
    }
  }

  /* serviços de apoio (monitors) */
  const services = readMonitors(extras.monitors);
  for (const sv of services) {
    if (sv.status !== "falha") continue;
    add({
      id: `service-${sv.key}`,
      severity: sv.impact,
      title: `${sv.label} indisponível`,
      detail: `O monitor do Fluig marca este serviço em falha. ${sv.effect}`,
    });
  }

  /* healthCheck */
  const health = extras.health ?? null;
  if (health && !health.ok) {
    add({
      id: "health-down",
      severity: "alta",
      title: "healthCheck não respondeu como saudável",
      detail: health.status !== null
        ? `GET /healthCheck retornou HTTP ${health.status}. O serviço pode estar subindo, parado ou sob falha.`
        : `GET /healthCheck falhou${health.error ? `: ${health.error}` : ""}.`,
    });
  } else if (health && health.durationMs > HEALTH_SLOW_MS) {
    add({
      id: "health-slow",
      severity: "baixa",
      title: `healthCheck lento (${formatInt(health.durationMs)} ms)`,
      detail: "O serviço respondeu, mas devagar. Pode indicar carga alta ou latência de rede até o ambiente.",
    });
  }

  alerts.sort((a, b) => RANK[a.severity] - RANK[b.severity]);
  const status: MonitoringStatus = alerts.some((a) => a.severity === "alta")
    ? "critico"
    : alerts.some((a) => a.severity === "media")
      ? "atencao"
      : "ok";

  return {
    collectedAt: now,
    status,
    alerts,
    gauges,
    jvm: { heapUsed: num(memory["heap-memory-usage"]), nonHeapUsed: num(memory["non-heap-memory-usage"]) },
    clusterNode: extras.clusterNode ?? null,
    connectedUsers,
    runtime: { startedAt: num(runtime.startTime), uptimeMs, systemUptimeSec: num(osInfo["system-uptime"]) },
    threads: {
      count: num(threading.count),
      peak: num(threading.peakCount),
      daemon: num(threading.deamonCount),
      totalStarted: num(threading.totalStartedCount),
    },
    database: {
      name: str(db.databaseName),
      version: str(db.databaseVersion),
      driver: str(db.driverName),
      driverVersion: str(db.driverVersion),
      sizeError,
      traffic: dbTraffic && Object.keys(dbTraffic).length > 0
        ? { sent: num(dbTraffic["bytes-sent"]) ?? num(dbTraffic.sent), received: num(dbTraffic["bytes-received"]) ?? num(dbTraffic.received) }
        : null,
      cacheConfig: str(cacheConfig.cacheAddress) ?? str(cacheConfig.address) ?? str(cacheConfig.status),
    },
    os: {
      cores: num(osInfo["server-core-system"]),
      arch: str(osInfo["server-arch-system"]),
      memTotal,
      memFree,
      diskTotal,
      diskFree,
      logSize,
      tempSize: num(osInfo["server-temp-size"]),
      heapMax,
      fileSystems,
    },
    externalConverter,
    pools,
    poolStatsOff,
    artifacts: {
      apps: artifactList(root.ARTIFACTS_APPS_DIR),
      core: artifactList(root.ARTIFACTS_CORE_DIR),
      system: artifactList(root.ARTIFACTS_SYSTEM_DIR),
    },
    licenses,
    licenseError: extras.licenseError ?? null,
    health,
    services,
    servicesError: extras.monitorsError ?? null,
  };
}

/**
 * Resumo em Markdown, pronto para colar no atendimento (mesma ideia do relatório de análise).
 * Sem a lista de artefatos (só a contagem) para ficar curto.
 */
export function buildMonitoringSummary(snapshot: MonitoringSnapshot, environmentName: string): string {
  const s = snapshot;
  const L: string[] = [];
  const statusLabel = { ok: "Saudável", atencao: "Atenção", critico: "Crítico" }[s.status];
  const when = new Date(s.collectedAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

  L.push(`# Monitoramento — ${environmentName}`);
  L.push(`Coletado em ${when}${s.clusterNode ? ` (nó ${s.clusterNode})` : ""}. Situação geral: **${statusLabel}**.`);

  if (s.alerts.length > 0) {
    L.push("\n## Alertas");
    for (const a of s.alerts) L.push(`- **[${a.severity}] ${a.title}** — ${a.detail}`);
  } else {
    L.push("\nNenhum alerta pelas regras atuais.");
  }

  L.push("\n## Indicadores");
  if (s.connectedUsers !== null) L.push(`- **Sessões ativas no portal:** ${formatInt(s.connectedUsers)}`);
  if (s.runtime.uptimeMs !== null) L.push(`- **Serviço ativo há:** ${formatUptime(s.runtime.uptimeMs)}`);
  if (s.threads.count !== null) {
    L.push(`- **Threads:** ${formatInt(s.threads.count)}${s.threads.peak !== null ? ` (pico ${formatInt(s.threads.peak)})` : ""}`);
  }
  for (const g of s.gauges) L.push(`- **${g.label}:** ${formatBytes(g.used)} de ${formatBytes(g.max)} (${formatPct(g.pct)})`);
  if (s.jvm.nonHeapUsed !== null) L.push(`- **Non-heap da JVM:** ${formatBytes(s.jvm.nonHeapUsed)}`);
  if (s.os.logSize !== null) L.push(`- **Diretório de logs:** ${formatBytes(s.os.logSize)}`);

  if (s.database.name) {
    L.push("\n## Banco de dados");
    L.push(`- ${s.database.version ?? s.database.name}`);
    if (s.database.driver) L.push(`- Driver: ${s.database.driver} ${s.database.driverVersion ?? ""}`.trim());
  }

  if (s.pools.length > 0) {
    L.push("\n## Pools de conexão");
    for (const p of s.pools) {
      L.push(`- **${p.name}:** min ${p.minPoolSize ?? "?"} / max ${p.maxPoolSize ?? "?"}, ativas ${p.active ?? "?"}, pico ${p.maxUsed ?? "?"}`);
    }
  }

  if (s.health) L.push(`\n## healthCheck\n- ${s.health.ok ? "Respondeu OK" : "Falhou"}${s.health.status !== null ? ` (HTTP ${s.health.status})` : ""} em ${formatInt(s.health.durationMs)} ms`);
  if (s.services.length > 0) {
    L.push("\n## Serviços de apoio");
    for (const sv of s.services) {
      const st = sv.status === "ok" ? "OK" : sv.status === "falha" ? "**FALHA**" : "não monitorado";
      L.push(`- ${sv.label}: ${st}${sv.successRate !== null && sv.status !== "nao-monitorado" ? ` (sucesso ${formatPct(sv.successRate)})` : ""}`);
    }
  }
  if (s.licenses.length > 0) {
    L.push("\n## Licenças");
    for (const l of s.licenses) L.push(`- Tenant ${l.tenantId ?? "?"}: ${l.activeUsers ?? "?"} usuários ativos, total ${l.total ?? "?"}, restantes ${l.remaining ?? "?"}`);
  }

  const total = s.artifacts.apps.length + s.artifacts.core.length + s.artifacts.system.length;
  L.push(`\n## Artefatos\n- Apps: ${s.artifacts.apps.length}, core: ${s.artifacts.core.length}, sistema: ${s.artifacts.system.length} (total ${total}).`);

  return L.join("\n");
}
