import type { TrendPoint } from "./trend";
import { formatBytes } from "./format";

/** Períodos da linha do tempo (valor de ?periodo= não é usado: fica só no estado da tela). */
export const TIMELINE_RANGES = [
  { id: "6h", label: "6 h", ms: 6 * 3_600_000 },
  { id: "12h", label: "12 h", ms: 12 * 3_600_000 },
  { id: "24h", label: "24 h", ms: 24 * 3_600_000 },
  { id: "7d", label: "7 dias", ms: 7 * 86_400_000 },
  { id: "30d", label: "30 dias", ms: 30 * 86_400_000 },
] as const;
export type TimelineRange = (typeof TIMELINE_RANGES)[number]["id"];

export type MetricUnit = "pct" | "bytes" | "count" | "ms";

/**
 * Uma série desenhada no gráfico. `secondary` é a linha tracejada (ex.: pico da JVM); `alt` é uma
 * segunda linha sólida, em outra cor; `limit` é uma linha de limite que varia com a coleta (ex.: 90%
 * do -Xmx) e fica fora do pico, da média e do mínimo.
 */
export type SeriesDef = {
  key: string;
  label: string;
  get: (p: TrendPoint) => number | null;
  secondary?: boolean;
  alt?: boolean;
  limit?: boolean;
};

export type MetricDef = {
  id: string;
  title: string;
  unit: MetricUnit;
  /** Linhas de referência (ex.: 80% atenção, 90% crítico), na mesma régua dos alertas. */
  thresholds?: { value: number; tone: "warning" | "danger" }[];
  series: SeriesDef[];
  hint: string;
  /** Valores absolutos da coleta (ex.: "12,1 GB de 16 GB · livre 3,9 GB"), como na aba Recursos. */
  detail?: (p: TrendPoint) => string | null;
};

const pct = (used: number | null, max: number | null) => (used !== null && max !== null && max > 0 ? (used / max) * 100 : null);
const sum = (a: number | null | undefined, b: number | null | undefined) => (a != null && b != null ? a + b : null);
/** "usado de total", com o livre quando faz sentido (memória e disco). */
function usedOf(used: number | null | undefined, total: number | null | undefined, withFree = false): string | null {
  if (used == null || total == null || total <= 0) return null;
  const base = `${formatBytes(used)} de ${formatBytes(total)}`;
  return withFree ? `${base} · livre ${formatBytes(Math.max(0, total - used))}` : base;
}
const PCT_THRESHOLDS: MetricDef["thresholds"] = [
  { value: 80, tone: "warning" },
  { value: 90, tone: "danger" },
];

/** Indicadores da linha do tempo, na ordem em que aparecem. */
export const TIMELINE_METRICS: MetricDef[] = [
  {
    id: "heap",
    title: "Heap (Old Gen)",
    unit: "pct",
    thresholds: PCT_THRESHOLDS,
    hint: "Uso da memória da JVM em cada coleta. A linha tracejada é o maior uso desde que o Fluig subiu, e pega picos entre uma coleta e outra.",
    series: [
      { key: "heap", label: "Uso na coleta", get: (p) => pct(p.heapUsed, p.heapMax) },
      { key: "heapPeak", label: "Pico da JVM", get: (p) => pct(p.heapPeak, p.heapMax), secondary: true },
    ],
    detail: (p) => usedOf(p.heapUsed, p.heapMax),
  },
  {
    id: "jvm",
    title: "Memória da JVM (heap + non-heap)",
    unit: "bytes",
    hint: "Heap inteiro somado às áreas fora do heap (metaspace, code cache). A linha vermelha é 90% do heap máximo (-Xmx): a soma encostando nela por muito tempo indica falta de memória.",
    series: [
      { key: "jvm", label: "Heap + non-heap", get: (p) => sum(p.jvmHeapUsed, p.nonHeapUsed) },
      { key: "nonHeap", label: "Non-heap", get: (p) => p.nonHeapUsed ?? null, alt: true },
      { key: "jvmLimit", label: "90% do -Xmx", get: (p) => (p.jvmHeapMax ? p.jvmHeapMax * 0.9 : null), limit: true },
    ],
    detail: (p) => (p.jvmHeapMax ? `-Xmx ${formatBytes(p.jvmHeapMax)}` : null),
  },
  {
    id: "memory",
    title: "Memória do servidor",
    unit: "pct",
    thresholds: PCT_THRESHOLDS,
    hint: "Memória física do servidor em uso.",
    series: [{ key: "memory", label: "Em uso", get: (p) => pct(p.memoryUsed, p.memoryTotal) }],
    detail: (p) => usedOf(p.memoryUsed, p.memoryTotal, true),
  },
  {
    id: "disk",
    title: "Disco",
    unit: "pct",
    thresholds: PCT_THRESHOLDS,
    hint: "Espaço usado no disco do servidor.",
    series: [{ key: "disk", label: "Usado", get: (p) => pct(p.diskUsed, p.diskTotal) }],
    detail: (p) => usedOf(p.diskUsed, p.diskTotal, true),
  },
  {
    id: "metaspace",
    title: "Metaspace",
    unit: "pct",
    thresholds: PCT_THRESHOLDS,
    hint: "Memória de classes da JVM. Crescimento contínuo pode indicar vazamento por redeploy de artefatos.",
    series: [{ key: "metaspace", label: "Em uso", get: (p) => pct(p.metaspaceUsed, p.metaspaceMax) }],
    detail: (p) => usedOf(p.metaspaceUsed, p.metaspaceMax),
  },
  {
    id: "users",
    title: "Sessões ativas",
    unit: "count",
    hint: "Sessões ativas no momento da coleta.",
    series: [{ key: "users", label: "Conectados", get: (p) => p.users }],
  },
  {
    id: "threads",
    title: "Threads",
    unit: "count",
    hint: "Threads da JVM na coleta. A linha tracejada é o pico desde que o Fluig subiu.",
    series: [
      { key: "threads", label: "Na coleta", get: (p) => p.threads },
      { key: "threadsPeak", label: "Pico da JVM", get: (p) => p.threadsPeak, secondary: true },
    ],
  },
  {
    id: "health",
    title: "Latência do healthCheck",
    unit: "ms",
    thresholds: [{ value: 2000, tone: "warning" }],
    hint: "Tempo de resposta do GET /healthCheck. Acima de 2 s vira alerta.",
    series: [{ key: "health", label: "Latência", get: (p) => p.healthMs }],
  },
  {
    id: "logs",
    title: "Diretório de logs",
    unit: "bytes",
    hint: "Tamanho da pasta de logs. Degraus para baixo indicam rotação ou limpeza.",
    series: [{ key: "logs", label: "Tamanho", get: (p) => p.logSize }],
  },
  {
    id: "alerts",
    title: "Alertas por coleta",
    unit: "count",
    hint: "Quantos alertas cada coleta gerou.",
    series: [{ key: "alerts", label: "Alertas", get: (p) => p.alerts }],
  },
];

export function formatMetric(value: number, unit: MetricUnit): string {
  switch (unit) {
    case "pct":
      return `${value.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
    case "bytes":
      return formatBytes(value);
    case "ms":
      return value >= 1000 ? `${(value / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} s` : `${Math.round(value).toLocaleString("pt-BR")} ms`;
    default:
      return Math.round(value).toLocaleString("pt-BR");
  }
}

/** Pontos dentro do período, contado a partir da coleta mais recente (não do relógio). */
export function pointsInRange(points: TrendPoint[], range: TimelineRange): TrendPoint[] {
  if (points.length === 0) return [];
  const ms = TIMELINE_RANGES.find((r) => r.id === range)?.ms ?? TIMELINE_RANGES[0].ms;
  const end = points[points.length - 1].at;
  return points.filter((p) => p.at >= end - ms);
}

/** Nós do cluster vistos no histórico (sufixo do JSESSIONID), em ordem alfabética. */
export function clusterNodes(points: TrendPoint[]): string[] {
  const set = new Set<string>();
  for (const p of points) if (p.clusterNode) set.add(p.clusterNode);
  return [...set].sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));
}

/** Só as coletas atendidas por um nó; `null` = todos. */
export function filterByNode(points: TrendPoint[], node: string | null): TrendPoint[] {
  return node ? points.filter((p) => p.clusterNode === node) : points;
}

/** Colunas da exportação, com nome em pt-BR e o valor bruto (bytes, ms, contagens). */
const EXPORT_COLUMNS: { header: string; get: (p: TrendPoint) => string | number | null | undefined }[] = [
  { header: "coletado_em", get: (p) => new Date(p.at).toISOString() },
  { header: "situacao", get: (p) => p.status },
  { header: "no_cluster", get: (p) => p.clusterNode },
  { header: "old_gen_usado_bytes", get: (p) => p.heapUsed },
  { header: "old_gen_max_bytes", get: (p) => p.heapMax },
  { header: "old_gen_pico_bytes", get: (p) => p.heapPeak },
  { header: "heap_usado_bytes", get: (p) => p.jvmHeapUsed },
  { header: "non_heap_usado_bytes", get: (p) => p.nonHeapUsed },
  { header: "heap_max_xmx_bytes", get: (p) => p.jvmHeapMax },
  { header: "metaspace_usado_bytes", get: (p) => p.metaspaceUsed },
  { header: "metaspace_max_bytes", get: (p) => p.metaspaceMax },
  { header: "memoria_servidor_usada_bytes", get: (p) => p.memoryUsed },
  { header: "memoria_servidor_total_bytes", get: (p) => p.memoryTotal },
  { header: "disco_usado_bytes", get: (p) => p.diskUsed },
  { header: "disco_total_bytes", get: (p) => p.diskTotal },
  { header: "logs_bytes", get: (p) => p.logSize },
  { header: "sessoes_ativas", get: (p) => p.users },
  { header: "threads", get: (p) => p.threads },
  { header: "threads_pico", get: (p) => p.threadsPeak },
  { header: "healthcheck_ms", get: (p) => p.healthMs },
  { header: "alertas", get: (p) => p.alerts },
  { header: "servicos_em_falha", get: (p) => p.servicesFailing },
];

/** CSV (separador ";" e BOM para o Excel em pt-BR abrir com acentos e colunas certas). */
export function timelineCsv(points: TrendPoint[]): string {
  const cell = (v: string | number | null | undefined) => {
    if (v === null || v === undefined) return "";
    const s = String(v);
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [EXPORT_COLUMNS.map((c) => c.header).join(";")];
  for (const p of points) lines.push(EXPORT_COLUMNS.map((c) => cell(c.get(p))).join(";"));
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

/** JSON com as mesmas colunas do CSV. */
export function timelineJson(points: TrendPoint[], meta: { environment: string; node: string | null; range: string }): string {
  return JSON.stringify(
    {
      ambiente: meta.environment,
      no_cluster: meta.node ?? "todos",
      periodo: meta.range,
      exportado_em: new Date().toISOString(),
      coletas: points.map((p) => Object.fromEntries(EXPORT_COLUMNS.map((c) => [c.header, c.get(p) ?? null]))),
    },
    null,
    2,
  );
}

export type SeriesValue = { at: number; value: number };
export type SeriesStats = { last: SeriesValue; peak: SeriesValue; min: SeriesValue; avg: number; count: number };

export function seriesValues(points: TrendPoint[], get: SeriesDef["get"]): SeriesValue[] {
  const out: SeriesValue[] = [];
  for (const p of points) {
    const v = get(p);
    if (v !== null && Number.isFinite(v)) out.push({ at: p.at, value: v });
  }
  return out;
}

/** Último, pico (com o horário em que ocorreu), mínimo e média. Null sem dados. */
export function seriesStats(values: SeriesValue[]): SeriesStats | null {
  if (values.length === 0) return null;
  let peak = values[0];
  let min = values[0];
  let sum = 0;
  for (const v of values) {
    if (v.value > peak.value) peak = v;
    if (v.value < min.value) min = v;
    sum += v.value;
  }
  return { last: values[values.length - 1], peak, min, avg: sum / values.length, count: values.length };
}

/**
 * Quebra a linha onde faltam coletas (ex.: cron parado ou ambiente fora do ar), para o gráfico não
 * ligar dois pontos distantes como se o valor tivesse variado em linha reta. Lacuna = mais de 3x a
 * mediana dos intervalos, com mínimo de 2 h (a coleta agendada é de hora em hora).
 */
export function splitOnGaps(values: SeriesValue[]): SeriesValue[][] {
  if (values.length < 2) return values.length ? [values] : [];
  const gaps = values.slice(1).map((v, i) => v.at - values[i].at).sort((a, b) => a - b);
  const median = gaps[Math.floor(gaps.length / 2)];
  const limit = Math.max(2 * 3_600_000, median * 3);
  const segments: SeriesValue[][] = [[values[0]]];
  for (let i = 1; i < values.length; i++) {
    if (values[i].at - values[i - 1].at > limit) segments.push([]);
    segments[segments.length - 1].push(values[i]);
  }
  return segments;
}

/** Limites do eixo Y com folga; percentuais ficam em 0–100 (ou até o maior valor, se passar). */
export function yDomain(values: number[], unit: MetricUnit, thresholds: number[] = []): [number, number] {
  if (unit === "pct") return [0, Math.max(100, ...values)];
  const all = [...values, ...thresholds.filter((t) => values.some((v) => v >= t * 0.6))];
  if (all.length === 0) return [0, 1];
  const max = Math.max(...all);
  const min = Math.min(...all);
  // Variação pequena perto do valor (ex.: log de 50 GB crescendo 200 MB): aproxima o eixo para a
  // variação aparecer. Caso contrário, o eixo começa em zero.
  // Só para tamanhos: em contagens e latência, aproximar exageraria variações de 1 ou 2 unidades.
  const lo = unit === "bytes" && min > 0 && max > min && (max - min) / max < 0.15 ? min - (max - min) : 0;
  const hi = max === lo ? lo + 1 : max + (max - lo) * 0.08;
  return [Math.max(0, lo), hi];
}

/* ------------------------------ cluster, reinícios e escala ------------------------------ */

/** Intervalo típico entre coletas do ambiente (mediana), para saber o que é "seguido" e o que é lacuna. */
export function typicalInterval(ats: number[]): number {
  if (ats.length < 2) return 15 * 60_000;
  const gaps = ats.slice(1).map((at, i) => at - ats[i]).sort((a, b) => a - b);
  return Math.max(60_000, gaps[Math.floor(gaps.length / 2)]);
}

/**
 * Nome curto de cada nó: tira o começo e o fim em comum
 * ("180380-fluig-elastic-...-2-5170blin-sp03" vira "2-5170blin"). Com um nó só, ou se sobrar
 * vazio, usa "Nó 1", "Nó 2"...
 */
export function nodeLabels(nodes: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  if (nodes.length < 2) {
    nodes.forEach((n, i) => (out[n] = n.length <= 16 ? n : `Nó ${i + 1}`));
    return out;
  }
  let pre = nodes[0].length;
  let suf = nodes[0].length;
  for (const n of nodes.slice(1)) {
    let i = 0;
    while (i < pre && i < n.length && n[i] === nodes[0][i]) i++;
    pre = i;
    let j = 0;
    while (j < suf && j < n.length && n[n.length - 1 - j] === nodes[0][nodes[0].length - 1 - j]) j++;
    suf = j;
  }
  // Só corta em separadores, para não partir um identificador ao meio.
  const cut = (s: string) => {
    let a = pre;
    while (a > 0 && !/[-_.]/.test(s[a - 1])) a--;
    let b = s.length - suf;
    while (b < s.length && !/[-_.]/.test(s[b])) b++;
    return s.slice(a, b).replace(/^[-_.]+|[-_.]+$/g, "");
  };
  const labels = nodes.map(cut);
  const unique = new Set(labels).size === labels.length && labels.every((l) => l.length > 0 && l.length <= 24);
  nodes.forEach((n, i) => (out[n] = unique ? labels[i] : `Nó ${i + 1}`));
  return out;
}

/**
 * Trechos de uma série de UM nó. Dois pontos seguidos do nó ficam ligados quando o nó foi visto
 * continuamente; quando, entre eles, as coletas foram atendidas por outro nó (o balanceador mandou
 * a sessão para lá), o trecho é uma "ponte" (o valor do nó não foi medido ali). Sem coleta nenhuma
 * por muito tempo, a linha quebra.
 */
export type NodeSegments = { segments: SeriesValue[][]; bridges: [SeriesValue, SeriesValue][] };

export function nodeSegments(values: SeriesValue[], envAts: number[], nodeAts: Set<number>): NodeSegments {
  if (values.length === 0) return { segments: [], bridges: [] };
  const step = typicalInterval(envAts);
  const outage = Math.max(2 * 3_600_000, step * 3);
  const segments: SeriesValue[][] = [[values[0]]];
  const bridges: [SeriesValue, SeriesValue][] = [];
  let k = 0;
  for (let i = 1; i < values.length; i++) {
    const a = values[i - 1];
    const b = values[i];
    // Coletas de outros nós entre a e b.
    while (k < envAts.length && envAts[k] <= a.at) k++;
    let other = 0;
    let lastEnv = a.at;
    let longestEmpty = 0;
    for (let j = k; j < envAts.length && envAts[j] < b.at; j++) {
      if (!nodeAts.has(envAts[j])) other++;
      longestEmpty = Math.max(longestEmpty, envAts[j] - lastEnv);
      lastEnv = envAts[j];
    }
    longestEmpty = Math.max(longestEmpty, b.at - lastEnv);
    const span = b.at - a.at;
    if (longestEmpty > outage) {
      segments.push([b]); // ambiente sem coleta: não liga
    } else if (other > 0 && span > step * 3) {
      bridges.push([a, b]); // outro nó atendeu: liga só com a ponte
      segments.push([b]);
    } else {
      segments[segments.length - 1].push(b);
    }
  }
  return { segments, bridges };
}

/**
 * Faixas em que o nó escolhido não foi medido porque as coletas foram para outro nó (inclusive
 * antes da primeira e depois da última coleta do nó no período). Faixas curtas (até 3 coletas)
 * não aparecem: são a alternância normal do balanceador.
 */
export function otherNodeBands(env: TrendPoint[], node: string, from: number, to: number): { from: number; to: number }[] {
  const pts = env.filter((p) => p.at >= from && p.at <= to);
  const step = typicalInterval(pts.map((p) => p.at));
  const mine = pts.filter((p) => p.clusterNode === node).map((p) => p.at);
  const edges = [from, ...mine, to];
  const bands: { from: number; to: number }[] = [];
  for (let i = 1; i < edges.length; i++) {
    const a = edges[i - 1];
    const b = edges[i];
    if (b - a <= step * 3) continue;
    const others = pts.filter((p) => p.at > a && p.at < b && p.clusterNode !== node);
    if (others.length === 0) continue;
    // Antes da primeira coleta do nó, a faixa começa onde há dado de outro nó (não no início do eixo).
    bands.push({ from: i === 1 ? others[0].at : a, to: b });
  }
  return bands;
}

export type Restart = {
  /** Horário do reinício (exato) ou da primeira coleta depois dele (provável). */
  at: number;
  /** Provável: o reinício aconteceu entre `after` e `at`. */
  after?: number;
  node: string | null;
  /** true = horário informado pelo Fluig (início da JVM); false = deduzido pelos picos que zeraram. */
  exact: boolean;
};

const PLAUSIBLE_START = Date.UTC(2015, 0, 1);

/**
 * Reinícios no período, por nó. Exato quando a coleta traz o início da JVM (migration 0021): o
 * início mudou entre duas coletas do mesmo nó. Sem esse dado (coletas antigas), deduz pelos picos
 * "desde que o Fluig subiu" (threads e Old Gen), que só diminuem quando a JVM reinicia.
 */
export function detectRestarts(points: TrendPoint[], from: number): Restart[] {
  const byNode = new Map<string, TrendPoint[]>();
  for (const p of points) {
    const key = p.clusterNode ?? "";
    byNode.set(key, [...(byNode.get(key) ?? []), p]);
  }
  const out: Restart[] = [];
  const seen = new Set<string>();
  const startOf = (p: TrendPoint) => (p.startedAt && p.startedAt >= PLAUSIBLE_START && p.startedAt <= p.at + 60_000 ? p.startedAt : null);
  for (const [key, list] of byNode) {
    const node = key || null;
    const add = (r: Restart, id: string) => {
      if (seen.has(id)) return;
      seen.add(id);
      out.push(r);
    };
    // Reinício antes da primeira coleta do nó, mas dentro do período.
    const s0 = startOf(list[0]);
    if (s0 !== null && s0 >= from) add({ at: s0, node, exact: true }, `${key}|${s0}`);
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1];
      const b = list[i];
      const sa = startOf(a);
      const sb = startOf(b);
      if (sa !== null && sb !== null) {
        if (sb - sa > 60_000) add({ at: Math.min(Math.max(sb, a.at), b.at), node, exact: true }, `${key}|${sb}`);
        continue;
      }
      const dropped = (x: number | null, y: number | null) => x !== null && y !== null && y < x * 0.99;
      if (dropped(a.threadsPeak, b.threadsPeak) || dropped(a.heapPeak, b.heapPeak)) {
        add({ at: b.at, after: a.at, node, exact: false }, `${key}|~${b.at}`);
      }
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

/** Escala com números redondos (0, 20 mil, 40 mil...) cobrindo [lo, hi]. Percentual: 0–100 de 25 em 25. */
export function niceScale(lo: number, hi: number, unit: MetricUnit): { lo: number; hi: number; ticks: number[] } {
  if (unit === "pct" && hi <= 100) return { lo: 0, hi: 100, ticks: [0, 25, 50, 75, 100] };
  const span = Math.max(hi - lo, Number.EPSILON);
  // Em bytes, passos em potências de 1024 multiplicadas por 1, 2, 2,5 ou 5 (ex.: 2 GB, 512 MB).
  const raw = span / 4;
  const mag = unit === "bytes" ? Math.pow(1024, Math.floor(Math.log(raw) / Math.log(1024))) : Math.pow(10, Math.floor(Math.log10(raw)));
  const steps = unit === "bytes" ? [1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024] : [1, 2, 2.5, 5, 10];
  const step = (steps.find((s) => s * mag >= raw) ?? steps[steps.length - 1]) * mag;
  const nlo = Math.floor(lo / step) * step;
  const nhi = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let t = nlo; t <= nhi + step / 2; t += step) ticks.push(Number(t.toPrecision(12)));
  return { lo: nlo, hi: nhi, ticks };
}

/** Leitura de um nó mais antiga que isto (em relação à última coleta do ambiente) não é "atual". */
export const STALE_MS = 2 * 3_600_000;

/** "há 25 min", "há 21 h", "há 3 dias". */
export function ageLabel(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (min < 60) return `há ${Math.max(1, min)} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `há ${h} h`;
  return `há ${Math.round(h / 24)} dias`;
}
