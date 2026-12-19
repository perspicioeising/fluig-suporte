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
