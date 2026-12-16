/**
 * Análise dos eventos do server.log: contagem por nível, erros agrupados por "assinatura"
 * (ignorando ids/datas/números que mudam), timeline por janela de tempo e painel do ambiente
 * extraído do bloco BootStrap. Funções puras.
 */

import { detach } from "./detach";
import { LOG_LEVELS, type LogEvent, type LogLevel } from "./log-parser";

/** Propriedades do ambiente que valem a pena destacar (chave no log -> rótulo). */
const ENV_KEYS: [string, string][] = [
  ["fluig.version", "Versão do Fluig"],
  ["fluig.version.name", "Codinome"],
  ["java.version", "Java"],
  ["java.vendor", "Fornecedor Java"],
  ["os.name", "Sistema operacional"],
  ["os.version", "Versão do SO"],
  ["user.timezone", "Fuso horário"],
  ["jboss.server.name", "Nome do servidor"],
  ["jboss.node.name", "Nó"],
  ["FLUIG_URL", "URL do Fluig"],
  ["org.jboss.boot.log.file", "Arquivo de log"],
];

export type EnvInfo = { label: string; key: string; value: string };

export type ErrorGroup = {
  signature: string;
  level: LogLevel;
  count: number;
  /** Mensagem representativa (a primeira ocorrência). */
  sample: string;
  category: string;
  /** Primeiro tipo de exceção identificado, se houver. */
  exception: string | null;
  firstEpochMs: number;
  lastEpochMs: number;
  firstLine: number;
};

export type TimelineBucket = {
  startEpochMs: number;
  total: number;
  errors: number;
  warns: number;
};

/** Um reinício (start) do servidor detectado no log, com o contexto que o antecede. */
export type Restart = {
  /** Momento do start detectado. */
  epochMs: number;
  line: number;
  /** Como o start foi reconhecido ("up and running" do Fluig ou WildFly "started"). */
  via: "fluig-bootstrap" | "wildfly-started";
  /** Shutdown/parada detectado imediatamente antes, se houver (limpo = restart planejado). */
  precededByShutdown: boolean;
  /** Houve OOM ou FATAL nos segundos anteriores ao start (indício de crash). */
  precededByCrashSignal: "oom" | "fatal" | null;
  /** Tempo de indisponibilidade estimado (ms) entre a parada e este start, se mensurável. */
  downtimeMs: number | null;
  /**
   * Causa provável de falha na subida, detectada pelos erros que precederam ou acompanharam
   * este reinício. Null quando não há padrão reconhecido.
   */
  startupFailureCause: "db-connection" | "port-in-use" | "update-failed" | null;
};

export type AvailabilityAnalysis = {
  restarts: Restart[];
  /** true quando há vários reinícios em janela curta (instabilidade/crash loop). */
  crashLoop: boolean;
};

export type LogSummary = {
  totalEvents: number;
  counts: Record<LogLevel, number>;
  /** Intervalo coberto pelo log. */
  firstEpochMs: number | null;
  lastEpochMs: number | null;
  environment: EnvInfo[];
  /** Grupos de ERROR/FATAL/WARN, do mais frequente ao menos. */
  errorGroups: ErrorGroup[];
  /**
   * Ocorrências por padrão e janela de tempo (assinatura -> { início da janela em ms -> contagem }),
   * dos padrões mais frequentes. Permite contar com exatidão dentro de um período, sem guardar eventos.
   * Ausente em análises restauradas de versões antigas.
   */
  groupBuckets?: Record<string, Record<string, number>>;
  timeline: TimelineBucket[];
  bucketMs: number;
  /** Reinícios do servidor e indisponibilidade inferida a partir deles. */
  availability: AvailabilityAnalysis;
};

const EXCEPTION_RE = /\b([a-zA-Z_][\w.]*\.(?:[A-Z]\w*)?(?:Exception|Error))\b/;

/** Normaliza a mensagem para agrupar ocorrências equivalentes: remove números, uuids, aspas, hex. */
export function signatureOf(event: Pick<LogEvent, "message" | "category">): string {
  const base = event.message
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "<uuid>")
    .replace(/\b0x[0-9a-fA-F]+\b/g, "<hex>")
    .replace(/\b\d[\d.,:]*\b/g, "<n>")
    .replace(/["'`][^"'`]*["'`]/g, "<str>")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
  return `${event.category}|${base}`;
}

function firstException(event: LogEvent): string | null {
  return EXCEPTION_RE.exec(event.message)?.[1] ?? EXCEPTION_RE.exec(event.detail)?.[1] ?? null;
}

/** Extrai o painel do ambiente do bloco BootStrap (linhas "chave=valor"). */
export function extractEnvironment(events: LogEvent[]): EnvInfo[] {
  const found = new Map<string, string>();
  for (const e of events) {
    if (!e.category.includes("BootStrap")) continue;
    const eq = e.message.indexOf("=");
    if (eq <= 0) continue;
    const key = e.message.slice(0, eq).trim();
    const value = e.message.slice(eq + 1).trim();
    if (value && !found.has(key)) found.set(key, value);
  }
  return ENV_KEYS.filter(([key]) => found.has(key)).map(([key, label]) => ({
    key,
    label,
    value: found.get(key)!,
  }));
}

// Marcadores de disponibilidade do servidor (WildFly/JBoss + Fluig).
// "up and running": o Fluig terminou de subir e está atendendo (marcador definitivo).
const UP_AND_RUNNING_RE = /up and running|is up and running|fluig .*(?:iniciad|dispon[íi]vel)|plataforma .*(?:iniciad|no ar)/i;
// WildFly terminou de subir ("started in N ms"): serviço de aplicação pronto.
const WILDFLY_STARTED_RE = /WFLYSRV0025|started in \d+ms|started \(with errors\) in \d+ms/i;
// Parada do servidor (shutdown limpo = manutenção; sem isso antes de um start = possível crash).
const SHUTDOWN_RE = /WFLYSRV0050|stopped in \d+ms|Shutdown|shutting down|JBAS015950|Undeploying/i;

// Padrões de causa de falha na subida: detectados nos eventos próximos ao reinício.
const STARTUP_CAUSE_RES: { cause: Restart["startupFailureCause"]; re: RegExp }[] = [
  { cause: "db-connection", re: /IJ000453|IJ031084.*Unable to create connection|Communications link failure|CannotGetJdbcConnection|Unable to get managed connection.*(?:FluigDS|jdbc)/i },
  { cause: "port-in-use",   re: /Address already in use|BindException/i },
  { cause: "update-failed", re: /Update \d+ Failed|ERROR EXECUTING UPDATES|EXECUTION FAIL/i },
];

/** Janela (ms) para considerar reinícios próximos como instabilidade/crash loop. */
const CRASH_LOOP_WINDOW_MS = 30 * 60_000;
/** A partir de quantos reinícios na janela consideramos crash loop. */
const CRASH_LOOP_MIN = 3;

const OOM_RE = /OutOfMemoryError|Java heap space|Metaspace|GC overhead limit exceeded/i;
const CAUSE_WINDOW_MS = 10 * 60_000;

const isWarnOrWorse = (level: LogLevel) => level === "ERROR" || level === "FATAL" || level === "WARN";

/**
 * Detecção de reinícios em fluxo: recebe os eventos na ordem do arquivo, um a um, e guarda só
 * números (marcos de tempo e os erros que podem explicar uma falha de subida). Usada na leitura
 * de arquivos de qualquer tamanho e, sobre uma lista, por analyzeAvailability.
 */
export function createAvailabilityTracker() {
  // Momentos-chave em ordem cronológica.
  let lastShutdownMs: number | null = null;
  let lastShutdownIdx = -1;
  let lastOomMs: number | null = null;
  let lastFatalMs: number | null = null;
  // Evita contar o mesmo ciclo de subida várias vezes (bootstrap + starting + started juntos).
  let lastRestartMs: number | null = null;
  const restarts: Restart[] = [];
  // Erros/avisos que casam com uma causa de falha de subida, na ordem do arquivo. A janela de cada
  // reinício só é conhecida depois (vai até o próximo reinício), então a associação fica para o fim.
  const causeEpochs: number[] = [];
  const causes: NonNullable<Restart["startupFailureCause"]>[] = [];

  return {
    feed(e: LogEvent) {
      // sinais de crash que podem explicar um reinício logo em seguida
      if (OOM_RE.test(e.message)) lastOomMs = e.epochMs;
      if (e.level === "FATAL") lastFatalMs = e.epochMs;
      if (SHUTDOWN_RE.test(e.message)) {
        lastShutdownMs = e.epochMs;
        lastShutdownIdx = restarts.length;
      }

      if (isWarnOrWorse(e.level)) {
        const hay = e.detail ? `${e.message}\n${e.detail}` : e.message;
        for (const { cause, re } of STARTUP_CAUSE_RES) {
          if (re.test(hay)) {
            causeEpochs.push(e.epochMs);
            causes.push(cause!);
            break;
          }
        }
      }

      // Conta reinícios pelo marco de CONCLUSÃO da subida ("up and running" / WildFly started):
      // é quando o serviço volta a atender. O BootStrap/starting só marca o começo e aparece em
      // todo boot (inclusive o primeiro, normal), então não é usado como gatilho de reinício.
      const fluigUp = UP_AND_RUNNING_RE.test(e.message);
      if (!fluigUp && !WILDFLY_STARTED_RE.test(e.message)) return;

      // Agrupa marcos próximos do MESMO ciclo (ex.: "started in" seguido de "up and running") num reinício só.
      if (lastRestartMs !== null && e.epochMs - lastRestartMs < 2 * 60_000) return;

      const crashSignal: Restart["precededByCrashSignal"] =
        lastOomMs !== null && e.epochMs - lastOomMs < 5 * 60_000
          ? "oom"
          : lastFatalMs !== null && e.epochMs - lastFatalMs < 5 * 60_000
            ? "fatal"
            : null;

      const precededByShutdown = lastShutdownMs !== null && e.epochMs - lastShutdownMs < 10 * 60_000;
      const downtimeMs = precededByShutdown && lastShutdownMs !== null ? e.epochMs - lastShutdownMs : null;

      restarts.push({
        epochMs: e.epochMs,
        line: e.line,
        via: fluigUp ? "fluig-bootstrap" : "wildfly-started",
        precededByShutdown,
        precededByCrashSignal: crashSignal,
        downtimeMs,
        startupFailureCause: null, // preenchido em result()
      });
      lastRestartMs = e.epochMs;
      // consome o shutdown já associado
      if (lastShutdownIdx >= 0) lastShutdownMs = null;
    },

    result(): AvailabilityAnalysis {
      // Causa de falha na subida: o primeiro erro conhecido (na ordem do arquivo) dentro de 10 min
      // após o boot, ou até o próximo reinício.
      for (let i = 0; i < restarts.length; i++) {
        const r = restarts[i];
        const windowEnd =
          i + 1 < restarts.length ? Math.min(r.epochMs + CAUSE_WINDOW_MS, restarts[i + 1].epochMs) : r.epochMs + CAUSE_WINDOW_MS;
        for (let k = 0; k < causeEpochs.length; k++) {
          if (causeEpochs[k] >= r.epochMs && causeEpochs[k] <= windowEnd) {
            r.startupFailureCause = causes[k];
            break;
          }
        }
      }

      // Crash loop: CRASH_LOOP_MIN+ reinícios dentro de uma janela deslizante curta.
      let crashLoop = false;
      for (let i = 0; i < restarts.length; i++) {
        const windowEnd = restarts[i].epochMs + CRASH_LOOP_WINDOW_MS;
        const inWindow = restarts.filter((r) => r.epochMs >= restarts[i].epochMs && r.epochMs <= windowEnd).length;
        if (inWindow >= CRASH_LOOP_MIN) {
          crashLoop = true;
          break;
        }
      }
      return { restarts, crashLoop };
    },
  };
}

/**
 * Detecta reinícios do servidor e infere a indisponibilidade a partir deles — NÃO a partir
 * de silêncio no log (o Fluig reinicia rápido e volta a escrever logo). O sinal confiável é
 * o próprio ciclo parada/subida: medimos o tempo até o "up and running" e sinalizamos quando
 * há vários reinícios em janela curta (crash loop).
 */
export function analyzeAvailability(events: LogEvent[]): AvailabilityAnalysis {
  const tracker = createAvailabilityTracker();
  for (const e of events) tracker.feed(e);
  return tracker.result();
}

/**
 * Janelas possíveis da timeline (~120 pontos). Cada uma é múltipla da anterior: por isso dá para
 * contar numa janela fina enquanto o arquivo é lido e juntar as janelas depois, sem perder exatidão.
 */
const BUCKET_STEPS = [1_000, 5_000, 15_000, 30_000, 60_000, 300_000, 900_000, 1_800_000, 3_600_000, 21_600_000, 86_400_000];
/** Janela usada quando o log inteiro cabe num único instante. */
const SINGLE_INSTANT_BUCKET_MS = 60_000;

function chooseBucket(spanMs: number): number {
  const target = spanMs / 120;
  return BUCKET_STEPS.find((s) => s >= target) ?? BUCKET_STEPS[BUCKET_STEPS.length - 1];
}

const MAX_TRACKED_GROUPS = 500;

type BucketCounts = { total: number; errors: number; warns: number };

/** Junta contagens por janela numa janela maior (múltipla da atual). `merge` soma `from` em `into`. */
function regroup<T>(map: Map<number, T>, bucketMs: number, merge: (into: T, from: T) => void): Map<number, T> {
  const out = new Map<number, T>();
  for (const [start, value] of map) {
    const next = Math.floor(start / bucketMs) * bucketMs;
    const existing = out.get(next);
    if (existing) merge(existing, value);
    else out.set(next, value);
  }
  return out;
}

/**
 * Resumo do log em fluxo: alimente cada evento com feed() na ordem do arquivo e chame result() no
 * fim. A memória depende do número de padrões de erro e de janelas da timeline, não do tamanho do
 * arquivo: um log de 14 GB usa praticamente o mesmo que um de 200 MB. Os textos guardados são
 * copiados (detach) para não prender na memória o bloco do arquivo de onde vieram.
 */
export function createLogAggregator() {
  const counts = Object.fromEntries(LOG_LEVELS.map((l) => [l, 0])) as Record<LogLevel, number>;
  let total = 0;
  let first: number | null = null;
  let last: number | null = null;
  const groups = new Map<string, ErrorGroup>();
  const env = new Map<string, string>();
  const availability = createAvailabilityTracker();
  // Contagens na janela mais fina compatível com o período lido até agora.
  let bucketMs = BUCKET_STEPS[0];
  let timeline = new Map<number, BucketCounts>();
  const perGroup = new Map<string, Map<number, number>>();

  return {
    feed(e: LogEvent) {
      total++;
      counts[e.level]++;
      if (first === null || e.epochMs < first) first = e.epochMs;
      if (last === null || e.epochMs > last) last = e.epochMs;
      const wanted = chooseBucket(last - first);
      if (wanted > bucketMs) widenGroupBuckets(wanted);

      const start = Math.floor(e.epochMs / bucketMs) * bucketMs;
      let b = timeline.get(start);
      if (!b) {
        b = { total: 0, errors: 0, warns: 0 };
        timeline.set(start, b);
      }
      b.total++;
      if (e.level === "ERROR" || e.level === "FATAL") b.errors++;
      else if (e.level === "WARN") b.warns++;

      if (isWarnOrWorse(e.level)) {
        const sig = signatureOf(e);
        let group = groups.get(sig);
        if (group) {
          group.count++;
          group.lastEpochMs = Math.max(group.lastEpochMs, e.epochMs);
          group.firstEpochMs = Math.min(group.firstEpochMs, e.epochMs);
        } else {
          const exception = firstException(e);
          group = {
            signature: detach(sig),
            level: e.level,
            count: 1,
            sample: detach(e.message.slice(0, 300)),
            category: detach(e.category),
            exception: exception === null ? null : detach(exception),
            firstEpochMs: e.epochMs,
            lastEpochMs: e.epochMs,
            firstLine: e.line,
          };
          groups.set(group.signature, group);
        }
        let per = perGroup.get(group.signature);
        if (!per) {
          per = new Map();
          perGroup.set(group.signature, per);
        }
        per.set(start, (per.get(start) ?? 0) + 1);
      }

      if (e.category.includes("BootStrap")) {
        const eq = e.message.indexOf("=");
        if (eq > 0) {
          const key = e.message.slice(0, eq).trim();
          const value = e.message.slice(eq + 1).trim();
          if (value && !env.has(key)) env.set(detach(key), detach(value));
        }
      }

      availability.feed(e);
    },

    result(): LogSummary {
      const finalBucket = first !== null && last !== null && last > first ? chooseBucket(last - first) : SINGLE_INSTANT_BUCKET_MS;
      if (finalBucket > bucketMs) widenGroupBuckets(finalBucket);

      const severityRank: Record<string, number> = { FATAL: 0, ERROR: 1, WARN: 2 };
      const errorGroups = [...groups.values()].sort(
        (a, b) => b.count - a.count || severityRank[a.level] - severityRank[b.level],
      );

      const timelineList: TimelineBucket[] =
        first === null
          ? []
          : [...timeline.entries()]
              .map(([startEpochMs, c]) => ({ startEpochMs, total: c.total, errors: c.errors, warns: c.warns }))
              .sort((a, b) => a.startEpochMs - b.startEpochMs);

      // Contagem por padrão e janela (só os padrões mais frequentes, para limitar o tamanho do resultado).
      const groupBuckets: Record<string, Record<string, number>> = {};
      if (errorGroups.length > 0 && first !== null) {
        for (const g of errorGroups.slice(0, MAX_TRACKED_GROUPS)) {
          const per = perGroup.get(g.signature);
          if (!per) continue;
          const out: Record<string, number> = {};
          for (const [start, n] of per) out[String(start)] = n;
          groupBuckets[g.signature] = out;
        }
      }

      return {
        totalEvents: total,
        counts,
        firstEpochMs: first,
        lastEpochMs: last,
        environment: ENV_KEYS.filter(([key]) => env.has(key)).map(([key, label]) => ({ key, label, value: env.get(key)! })),
        errorGroups,
        groupBuckets,
        timeline: timelineList,
        bucketMs: finalBucket,
        availability: availability.result(),
      };
    },
  };

  /** Passa timeline e contagens por padrão para uma janela maior, somando as janelas que se juntam. */
  function widenGroupBuckets(next: number) {
    bucketMs = next;
    timeline = regroup(timeline, next, (a, b) => {
      a.total += b.total;
      a.errors += b.errors;
      a.warns += b.warns;
    });
    for (const [sig, map] of perGroup) {
      const out = new Map<number, number>();
      for (const [start, n] of map) {
        const k = Math.floor(start / next) * next;
        out.set(k, (out.get(k) ?? 0) + n);
      }
      perGroup.set(sig, out);
    }
  }
}

export function analyzeEvents(events: LogEvent[]): LogSummary {
  const aggregator = createLogAggregator();
  for (const e of events) aggregator.feed(e);
  return aggregator.result();
}
