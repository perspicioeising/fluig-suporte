import type { MonitoringSnapshot } from "./analysis";

/** Uma coleta guardada no histórico (só números). */
export type TrendPoint = {
  at: number;
  status: MonitoringSnapshot["status"];
  heapUsed: number | null;
  heapMax: number | null;
  memoryUsed: number | null;
  memoryTotal: number | null;
  diskUsed: number | null;
  diskTotal: number | null;
  logSize: number | null;
  users: number | null;
  threads: number | null;
  alerts: number;
  servicesFailing: number | null;
  /** Indicadores da migration 20261204000012 (null em coletas antigas ou sem a migration). */
  heapPeak: number | null;
  metaspaceUsed: number | null;
  metaspaceMax: number | null;
  threadsPeak: number | null;
  healthMs: number | null;
  /** Migration 20261209000018 (ausentes/null em coletas antigas ou sem a migration). */
  jvmHeapUsed?: number | null;
  nonHeapUsed?: number | null;
  /** JVM inteira: heap máximo (-Xmx) do relatório, para comparar com heap + non-heap. */
  jvmHeapMax?: number | null;
  clusterNode?: string | null;
  /** Migration 20261219000021: início da JVM (epoch ms), para marcar reinícios com o horário exato. */
  startedAt?: number | null;
};

/** Pontos que a Linha do tempo desenha por período (acima disso, rarefaz). */
export const MAX_TIMELINE_POINTS = 2000;

const THIN_FIELDS = [
  "heapUsed",
  "memoryUsed",
  "diskUsed",
  "logSize",
  "users",
  "threads",
  "alerts",
  "servicesFailing",
  "heapPeak",
  "metaspaceUsed",
  "threadsPeak",
  "healthMs",
  "jvmHeapUsed",
  "nonHeapUsed",
] as const satisfies readonly (keyof TrendPoint)[];

/**
 * Rarefaz o histórico para desenhar períodos longos (ex.: 30 dias com coleta a cada 3 min) sem
 * perder o que os gráficos mostram: amostra espaçada por igual (média e mínimo continuam fiéis) e
 * mantém sempre o pico e o mínimo de cada indicador, os reinícios (troca de startedAt) e as trocas
 * de nó do cluster, além do primeiro e do último ponto. Pontos inteiros, em ordem. Pura.
 */
export function thinPoints(points: TrendPoint[], max = MAX_TIMELINE_POINTS): TrendPoint[] {
  if (points.length <= max) return points;
  const keep = new Set<number>([0, points.length - 1]);
  for (const f of THIN_FIELDS) {
    let hi = -1;
    let lo = -1;
    points.forEach((p, i) => {
      const v = p[f];
      if (typeof v !== "number") return;
      if (hi < 0 || v > (points[hi][f] as number)) hi = i;
      if (lo < 0 || v < (points[lo][f] as number)) lo = i;
    });
    if (hi >= 0) keep.add(hi);
    if (lo >= 0) keep.add(lo);
  }
  for (let i = 1; i < points.length; i++) {
    if ((points[i].startedAt ?? null) !== (points[i - 1].startedAt ?? null) || (points[i].clusterNode ?? null) !== (points[i - 1].clusterNode ?? null)) {
      keep.add(i);
      keep.add(i - 1);
    }
  }
  const budget = Math.max(0, max - keep.size);
  const step = points.length / Math.max(1, budget);
  for (let j = 0; j < budget; j++) keep.add(Math.min(points.length - 1, Math.floor(j * step)));
  return [...keep].sort((a, b) => a - b).map((i) => points[i]);
}

export type DiskProjection =
  | { kind: "enche"; days: number; growthPerDay: number }
  | { kind: "estavel"; growthPerDay: number }
  | { kind: "insuficiente"; reason: string };

/** Extrai da coleta os números que vão para o histórico. */
export function pointFromSnapshot(s: MonitoringSnapshot): TrendPoint {
  const heap = s.gauges.find((g) => g.id === "old-gen") ?? s.gauges.find((g) => g.id === "heap");
  const mem = s.gauges.find((g) => g.id === "server-memory");
  const meta = s.gauges.find((g) => g.id === "metaspace");
  return {
    at: s.collectedAt,
    status: s.status,
    heapUsed: heap?.used ?? null,
    heapMax: heap?.max ?? null,
    memoryUsed: mem?.used ?? null,
    memoryTotal: mem?.max ?? null,
    diskUsed: s.os.diskTotal !== null && s.os.diskFree !== null ? s.os.diskTotal - s.os.diskFree : null,
    diskTotal: s.os.diskTotal,
    logSize: s.os.logSize,
    users: s.connectedUsers,
    threads: s.threads.count,
    alerts: s.alerts.length,
    servicesFailing: s.services.length > 0 ? s.services.filter((x) => x.status === "falha").length : null,
    // O pico do relatório é do Old Gen; só vale quando o medidor usado acima também é o Old Gen.
    heapPeak: heap?.id === "old-gen" ? (heap.peak ?? null) : null,
    metaspaceUsed: meta?.used ?? null,
    metaspaceMax: meta?.max ?? null,
    threadsPeak: s.threads.peak,
    healthMs: s.health ? Math.round(s.health.durationMs) : null,
    jvmHeapUsed: s.jvm.heapUsed,
    nonHeapUsed: s.jvm.nonHeapUsed,
    jvmHeapMax: s.os.heapMax,
    clusterNode: s.clusterNode,
    startedAt: s.runtime.startedAt,
  };
}

const DAY_MS = 86_400_000;
/** Precisa de pelo menos 6 horas de histórico para projetar (evita extrapolar ruído de minutos). */
const MIN_SPAN_MS = 6 * 3_600_000;
const MIN_POINTS = 3;
/** Crescimento abaixo de 50 MB/dia é tratado como estável. */
const STABLE_BYTES_PER_DAY = 50 * 1024 * 1024;

/**
 * Projeção de quando o disco enche, por regressão linear (mínimos quadrados) do espaço usado no
 * tempo. É uma estimativa: limpezas, rotação de logs e picos mudam a curva.
 */
export function projectDiskFull(points: TrendPoint[]): DiskProjection {
  const valid = points.filter((p) => p.diskUsed !== null && p.diskTotal !== null && p.diskTotal > 0);
  if (valid.length < MIN_POINTS) {
    return { kind: "insuficiente", reason: `São necessárias ao menos ${MIN_POINTS} coletas com dados de disco.` };
  }
  const t0 = Math.min(...valid.map((p) => p.at));
  const span = Math.max(...valid.map((p) => p.at)) - t0;
  if (span < MIN_SPAN_MS) {
    return { kind: "insuficiente", reason: "O histórico ainda cobre menos de 6 horas." };
  }
  const xs = valid.map((p) => (p.at - t0) / DAY_MS);
  const ys = valid.map((p) => p.diskUsed as number);
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  const slope = den === 0 ? 0 : num / den; // bytes por dia
  if (slope < STABLE_BYTES_PER_DAY) return { kind: "estavel", growthPerDay: slope };

  const last = valid.reduce((a, b) => (b.at > a.at ? b : a));
  const free = (last.diskTotal as number) - (last.diskUsed as number);
  return { kind: "enche", days: Math.max(0, free / slope), growthPerDay: slope };
}
