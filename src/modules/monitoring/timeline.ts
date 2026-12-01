import type { TrendPoint } from "./trend";
import { formatBytes } from "./format";

/** Períodos da linha do tempo (valor de ?periodo= não é usado: fica só no estado da tela). */
export const TIMELINE_RANGES = [
  { id: "24h", label: "24 h", ms: 24 * 3_600_000 },
  { id: "7d", label: "7 dias", ms: 7 * 86_400_000 },
  { id: "30d", label: "30 dias", ms: 30 * 86_400_000 },
] as const;
export type TimelineRange = (typeof TIMELINE_RANGES)[number]["id"];

export type MetricUnit = "pct" | "bytes" | "count" | "ms";

/** Uma série desenhada no gráfico. `secondary` é a linha tracejada (ex.: pico da JVM). */
export type SeriesDef = { key: string; label: string; get: (p: TrendPoint) => number | null; secondary?: boolean };

export type MetricDef = {
  id: string;
  title: string;
  unit: MetricUnit;
  /** Linhas de referência (ex.: 80% atenção, 90% crítico), na mesma régua dos alertas. */
  thresholds?: { value: number; tone: "warning" | "danger" }[];
  series: SeriesDef[];
  hint: string;
};

const pct = (used: number | null, max: number | null) => (used !== null && max !== null && max > 0 ? (used / max) * 100 : null);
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
  },
  {
    id: "memory",
    title: "Memória do servidor",
    unit: "pct",
    thresholds: PCT_THRESHOLDS,
    hint: "Memória física do servidor em uso.",
    series: [{ key: "memory", label: "Em uso", get: (p) => pct(p.memoryUsed, p.memoryTotal) }],
  },
  {
    id: "disk",
    title: "Disco",
    unit: "pct",
    thresholds: PCT_THRESHOLDS,
    hint: "Espaço usado no disco do servidor.",
    series: [{ key: "disk", label: "Usado", get: (p) => pct(p.diskUsed, p.diskTotal) }],
  },
  {
    id: "metaspace",
    title: "Metaspace",
    unit: "pct",
    thresholds: PCT_THRESHOLDS,
    hint: "Memória de classes da JVM. Crescimento contínuo pode indicar vazamento por redeploy de artefatos.",
    series: [{ key: "metaspace", label: "Em uso", get: (p) => pct(p.metaspaceUsed, p.metaspaceMax) }],
  },
  {
    id: "users",
    title: "Usuários conectados",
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
