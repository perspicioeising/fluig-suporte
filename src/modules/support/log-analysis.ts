/**
 * Análise dos eventos do server.log: contagem por nível, erros agrupados por "assinatura"
 * (ignorando ids/datas/números que mudam), timeline por janela de tempo e painel do ambiente
 * extraído do bloco BootStrap. Funções puras.
 */

import { detach } from "./detach";
import { causedByMessages } from "./log-citations";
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
  /**
   * Mensagens distintas das linhas "Caused by:" das ocorrências (até MAX_GROUP_CAUSES), na ordem em que
   * apareceram. A causa raiz é o trecho mais específico do erro: é com ela que artigos e casos casam.
   * Opcional: análises guardadas antes desta versão não têm.
   */
  causes?: string[];
};

/** Causas distintas guardadas por padrão (cada uma com até 300 caracteres). */
export const MAX_GROUP_CAUSES = 8;

/** Junta as causas novas sem repetir, até o teto. */
function addCauses(group: ErrorGroup, causes: readonly string[]) {
  for (const c of causes) {
    const list = (group.causes ??= []);
    if (list.length >= MAX_GROUP_CAUSES) return;
    const short = c.slice(0, 300);
    if (!list.includes(short)) list.push(detach(short));
  }
}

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
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s"'<>]+/gi, "<url>")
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
 * O que um evento significa para a disponibilidade. Só eventos com algum sinal viram marco; os
 * demais não mudam o estado da detecção. Por isso a análise em paralelo pode extrair os marcos de
 * cada pedaço do arquivo e processá-los depois, em ordem, com o mesmo resultado da leitura contínua.
 */
export type AvailabilityMarker = {
  epochMs: number;
  line: number;
  oom: boolean;
  fatal: boolean;
  shutdown: boolean;
  cause: Restart["startupFailureCause"];
  up: Restart["via"] | null;
};

export function availabilityMarker(e: LogEvent): AvailabilityMarker | null {
  const oom = OOM_RE.test(e.message);
  const fatal = e.level === "FATAL";
  const shutdown = SHUTDOWN_RE.test(e.message);
  let cause: Restart["startupFailureCause"] = null;
  if (isWarnOrWorse(e.level)) {
    const hay = e.detail ? `${e.message}\n${e.detail}` : e.message;
    for (const c of STARTUP_CAUSE_RES) {
      if (c.re.test(hay)) {
        cause = c.cause;
        break;
      }
    }
  }
  const up: AvailabilityMarker["up"] = UP_AND_RUNNING_RE.test(e.message)
    ? "fluig-bootstrap"
    : WILDFLY_STARTED_RE.test(e.message)
      ? "wildfly-started"
      : null;
  if (!oom && !fatal && !shutdown && !cause && !up) return null;
  return { epochMs: e.epochMs, line: e.line, oom, fatal, shutdown, cause, up };
}

/**
 * Detecção de reinícios em fluxo: recebe os eventos (ou os marcos) na ordem do arquivo e guarda só
 * números. Usada na leitura de arquivos de qualquer tamanho e, sobre uma lista, por analyzeAvailability.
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

  function feedMarker(e: AvailabilityMarker) {
    // sinais de crash que podem explicar um reinício logo em seguida
    if (e.oom) lastOomMs = e.epochMs;
    if (e.fatal) lastFatalMs = e.epochMs;
    if (e.shutdown) {
      lastShutdownMs = e.epochMs;
      lastShutdownIdx = restarts.length;
    }
    if (e.cause) {
      causeEpochs.push(e.epochMs);
      causes.push(e.cause);
    }

    // Conta reinícios pelo marco de CONCLUSÃO da subida ("up and running" / WildFly started):
    // é quando o serviço volta a atender. O BootStrap/starting só marca o começo e aparece em
    // todo boot (inclusive o primeiro, normal), então não é usado como gatilho de reinício.
    if (!e.up) return;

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
      via: e.up,
      precededByShutdown,
      precededByCrashSignal: crashSignal,
      downtimeMs,
      startupFailureCause: null, // preenchido em result()
    });
    lastRestartMs = e.epochMs;
    // consome o shutdown já associado
    if (lastShutdownIdx >= 0) lastShutdownMs = null;
  }

  return {
    feed(e: LogEvent) {
      const marker = availabilityMarker(e);
      if (marker) feedMarker(marker);
    },
    feedMarker,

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

/** Estado de um trecho do log, enviável entre processos (Web Worker) e combinável com absorb(). */
export type LogPartial = {
  total: number;
  counts: Record<LogLevel, number>;
  first: number | null;
  last: number | null;
  bucketMs: number;
  timeline: [number, number, number, number][];
  /** Padrões na ordem da primeira ocorrência (a ordem desempata a classificação). */
  groups: ErrorGroup[];
  perGroup: [string, [number, number][]][];
  occurrences: [string, number[]][];
  env: [string, string][];
  markers: AvailabilityMarker[];
};

/**
 * Resumo do log em fluxo: alimente cada evento com feed() na ordem do arquivo e chame result() no
 * fim. A memória depende do número de padrões de erro e de janelas da timeline, não do tamanho do
 * arquivo: um log de 14 GB usa praticamente o mesmo que um de 200 MB. Os textos guardados são
 * copiados (detach) para não prender na memória o bloco do arquivo de onde vieram.
 *
 * Na análise em paralelo, cada pedaço do arquivo tem o seu agregador; partial() exporta o estado e
 * absorb() junta os pedaços NA ORDEM DO ARQUIVO, chegando ao mesmo resultado da leitura contínua.
 */
export function createLogAggregator() {
  const counts = Object.fromEntries(LOG_LEVELS.map((l) => [l, 0])) as Record<LogLevel, number>;
  let total = 0;
  let first: number | null = null;
  let last: number | null = null;
  const groups = new Map<string, ErrorGroup>();
  const env = new Map<string, string>();
  // Marcos de disponibilidade na ordem do arquivo (processados em result()).
  const markers: AvailabilityMarker[] = [];
  // Linha de cada ocorrência de cada padrão (todas, não uma amostra): ~4 bytes por erro/aviso.
  const occurrences = new Map<string, number[]>();
  // Contagens na janela mais fina compatível com o período lido até agora.
  let bucketMs = BUCKET_STEPS[0];
  let timeline = new Map<number, BucketCounts>();
  const perGroup = new Map<string, Map<number, number>>();

  function addTimeline(start: number, t: number, errors: number, warns: number) {
    let b = timeline.get(start);
    if (!b) {
      b = { total: 0, errors: 0, warns: 0 };
      timeline.set(start, b);
    }
    b.total += t;
    b.errors += errors;
    b.warns += warns;
  }

  function addPerGroup(sig: string, start: number, n: number) {
    let per = perGroup.get(sig);
    if (!per) {
      per = new Map();
      perGroup.set(sig, per);
    }
    per.set(start, (per.get(start) ?? 0) + n);
  }

  /** Garante a janela da timeline para o período lido até agora (e no mínimo `atLeast`). */
  function ensureBucket(atLeast: number) {
    const wanted = Math.max(atLeast, first !== null && last !== null ? chooseBucket(last - first) : BUCKET_STEPS[0]);
    if (wanted > bucketMs) widenGroupBuckets(wanted);
  }

  return {
    feed(e: LogEvent) {
      total++;
      counts[e.level]++;
      if (first === null || e.epochMs < first) first = e.epochMs;
      if (last === null || e.epochMs > last) last = e.epochMs;
      ensureBucket(bucketMs);

      const start = Math.floor(e.epochMs / bucketMs) * bucketMs;
      addTimeline(start, 1, e.level === "ERROR" || e.level === "FATAL" ? 1 : 0, e.level === "WARN" ? 1 : 0);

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
        if (e.detail && (group.causes?.length ?? 0) < MAX_GROUP_CAUSES) addCauses(group, causedByMessages(e.detail));
        let lines = occurrences.get(group.signature);
        if (!lines) {
          lines = [];
          occurrences.set(group.signature, lines);
        }
        lines.push(e.line);
        addPerGroup(group.signature, start, 1);
      }

      if (e.category.includes("BootStrap")) {
        const eq = e.message.indexOf("=");
        if (eq > 0) {
          const key = e.message.slice(0, eq).trim();
          const value = e.message.slice(eq + 1).trim();
          if (value && !env.has(key)) env.set(detach(key), detach(value));
        }
      }

      const marker = availabilityMarker(e);
      if (marker) markers.push(marker);
    },

    /** Estado deste trecho, para juntar com outros (análise em paralelo). */
    partial(): LogPartial {
      return {
        total,
        counts: { ...counts },
        first,
        last,
        bucketMs,
        timeline: [...timeline].map(([s, c]) => [s, c.total, c.errors, c.warns]),
        groups: [...groups.values()],
        perGroup: [...perGroup].map(([sig, m]) => [sig, [...m]]),
        occurrences: [...occurrences],
        env: [...env],
        markers,
      };
    },

    /** Junta um trecho POSTERIOR a tudo o que já foi lido (os trechos entram na ordem do arquivo). */
    absorb(p: LogPartial) {
      total += p.total;
      for (const l of LOG_LEVELS) counts[l] += p.counts[l];
      if (p.first !== null && (first === null || p.first < first)) first = p.first;
      if (p.last !== null && (last === null || p.last > last)) last = p.last;
      ensureBucket(p.bucketMs);
      for (const [s, t, er, w] of p.timeline) addTimeline(Math.floor(s / bucketMs) * bucketMs, t, er, w);
      for (const g of p.groups) {
        const existing = groups.get(g.signature);
        if (existing) {
          existing.count += g.count;
          existing.firstEpochMs = Math.min(existing.firstEpochMs, g.firstEpochMs);
          existing.lastEpochMs = Math.max(existing.lastEpochMs, g.lastEpochMs);
          if (g.causes?.length) addCauses(existing, g.causes);
        } else {
          groups.set(g.signature, { ...g, ...(g.causes ? { causes: [...g.causes] } : {}) });
        }
      }
      for (const [sig, entries] of p.perGroup) for (const [s, n] of entries) addPerGroup(sig, Math.floor(s / bucketMs) * bucketMs, n);
      for (const [sig, lines] of p.occurrences) {
        const list = occurrences.get(sig);
        if (!list) occurrences.set(sig, lines.slice());
        else for (const l of lines) list.push(l);
      }
      for (const [k, v] of p.env) if (!env.has(k)) env.set(k, v);
      for (const m of p.markers) markers.push(m);
    },

    /** Linhas de todas as ocorrências de cada padrão (assinatura -> linhas em ordem crescente). */
    occurrences(): Record<string, number[]> {
      return Object.fromEntries(occurrences);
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

      const availability = createAvailabilityTracker();
      for (const m of markers) availability.feedMarker(m);

      return {
        totalEvents: total,
        counts: { ...counts },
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
