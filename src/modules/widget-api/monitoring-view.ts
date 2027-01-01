import type { MonitoringSnapshot } from "@/modules/monitoring/analysis";
import type { DiskProjection, TrendPoint } from "@/modules/monitoring/trend";

/**
 * Visão do Monitoramento para o widget do Fluig: os mesmos números da tela do Fluig Hubble, já
 * resumidos (o widget só desenha). Sem artefatos, pools nem dados do banco: o widget mostra o
 * que serve ao cliente acompanhar a saúde do próprio ambiente. Função pura, testada.
 */
export type WidgetMonitoring = {
  environment: string;
  collectedAt: number;
  status: MonitoringSnapshot["status"];
  health: { ok: boolean; ms: number } | null;
  clusterNode: string | null;
  kpis: { users: number | null; threads: number | null; threadsPeak: number | null; uptimeMs: number | null };
  gauges: { id: string; label: string; pct: number; used: number; max: number; peak: number | null }[];
  alerts: { severity: "alta" | "media" | "baixa"; title: string; detail: string }[];
  services: { label: string; status: "ok" | "falha" | "nao-monitorado" }[];
  licenses: { tenantId: number | null; activeUsers: number | null; total: number | null }[];
  disk: { days: number | null; growthPerDay: number | null; note: string | null };
  /** Últimas 24 h, no máximo 96 pontos. Percentuais 0–100 (null quando sem dado). */
  trend: { at: number; heapPct: number | null; diskPct: number | null; users: number | null }[];
};

const DAY_MS = 86_400_000;
const MAX_TREND_POINTS = 96;
const pct = (used: number | null, max: number | null) =>
  used !== null && max !== null && max > 0 ? Math.round((used / max) * 1000) / 10 : null;

export function toWidgetMonitoring(input: {
  environment: string;
  snapshot: MonitoringSnapshot;
  points: TrendPoint[];
  projection: DiskProjection | null;
}): WidgetMonitoring {
  const { snapshot: s, points, projection } = input;
  const since = s.collectedAt - DAY_MS;
  const recent = points.filter((p) => p.at >= since);
  const step = Math.max(1, Math.ceil(recent.length / MAX_TREND_POINTS));
  const trend = recent
    .filter((_, i) => i % step === 0 || i === recent.length - 1)
    .map((p) => ({ at: p.at, heapPct: pct(p.heapUsed, p.heapMax), diskPct: pct(p.diskUsed, p.diskTotal), users: p.users }));

  const disk: WidgetMonitoring["disk"] =
    projection?.kind === "enche"
      ? { days: Math.round(projection.days), growthPerDay: projection.growthPerDay, note: null }
      : projection?.kind === "estavel"
        ? { days: null, growthPerDay: projection.growthPerDay, note: "estavel" }
        : { days: null, growthPerDay: null, note: projection?.kind === "insuficiente" ? "insuficiente" : null };

  return {
    environment: input.environment,
    collectedAt: s.collectedAt,
    status: s.status,
    health: s.health ? { ok: s.health.ok, ms: Math.round(s.health.durationMs) } : null,
    clusterNode: s.clusterNode,
    kpis: { users: s.connectedUsers, threads: s.threads.count, threadsPeak: s.threads.peak, uptimeMs: s.runtime.uptimeMs },
    gauges: s.gauges.map((g) => ({ id: g.id, label: g.label, pct: Math.round(g.pct * 10) / 10, used: g.used, max: g.max, peak: g.peak ?? null })),
    alerts: s.alerts.map((a) => ({ severity: a.severity, title: a.title, detail: a.detail })),
    services: s.services.map((sv) => ({ label: sv.label, status: sv.status })),
    licenses: s.licenses.map((l) => ({ tenantId: l.tenantId, activeUsers: l.activeUsers, total: l.total })),
    disk,
    trend,
  };
}

/** Histórico enviado ao widget completo: o dataset do Fluig leva a resposta inteira numa coluna. */
export const WIDGET_TREND_DAYS = 7;
export const WIDGET_TREND_MAX_POINTS = 1000;

/**
 * Corta o histórico para o widget: últimos 7 dias e, se passar de 1.000 coletas, uma a cada N (a
 * mais recente sempre fica). A coleta "anterior" (comparação dos KPIs) não muda.
 */
export function trimTrendForWidget<T extends { available: true; points: TrendPoint[]; previous?: TrendPoint | null } | { available: false; reason: string }>(
  trend: T,
  now = Date.now(),
): T {
  if (!trend.available) return trend;
  const recent = trend.points.filter((p) => p.at >= now - WIDGET_TREND_DAYS * DAY_MS);
  if (recent.length <= WIDGET_TREND_MAX_POINTS) return { ...trend, points: recent };
  const step = Math.ceil(recent.length / WIDGET_TREND_MAX_POINTS);
  const last = recent.length - 1;
  const points = recent.filter((_, i) => (last - i) % step === 0);
  return { ...trend, points };
}
