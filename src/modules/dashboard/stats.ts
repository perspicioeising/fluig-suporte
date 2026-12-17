/**
 * Contas do Início (dashboard): séries por dia e mapa de saúde. Funções puras, testadas em
 * tests/dashboard-stats.test.ts. Os dias seguem o fuso de São Paulo (o do usuário).
 */

export const DASHBOARD_TZ = "America/Sao_Paulo";

const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: DASHBOARD_TZ, year: "numeric", month: "2-digit", day: "2-digit" });

/** Dia (AAAA-MM-DD) de um instante, no fuso do dashboard. */
export function dayKey(ms: number): string {
  return dayFormat.format(new Date(ms));
}

/** Os últimos `days` dias, do mais antigo ao de hoje. */
export function lastDays(now: number, days: number): string[] {
  const out: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const key = dayKey(now - i * 86_400_000);
    if (out[out.length - 1] !== key) out.push(key);
  }
  // Horário de verão pode repetir/pular um dia no cálculo por 24 h: completa até ter `days` dias distintos.
  let back = days;
  while (out.length < days) out.unshift(dayKey(now - back++ * 86_400_000));
  return out.slice(-days);
}

export type DailyPoint = { day: string; value: number };

/** Conta por dia: quantos itens caíram em cada um dos dias pedidos (dias sem item ficam com 0). */
export function countByDay(timestamps: string[], days: string[]): DailyPoint[] {
  const counts = new Map(days.map((d) => [d, 0]));
  for (const t of timestamps) {
    const key = dayKey(Date.parse(t));
    if (counts.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return days.map((day) => ({ day, value: counts.get(day) ?? 0 }));
}

export type RequestRow = { created_at: string; status_code: number | null; error: string | null; duration_ms: number | null };

/** Falhou: erro de rede/tempo ou resposta HTTP 4xx/5xx. */
export const requestFailed = (r: Pick<RequestRow, "status_code" | "error">) => !!r.error || (r.status_code !== null && r.status_code >= 400);

export type RequestStats = {
  total: number;
  failed: number;
  /** Porcentagem de falhas no período (null sem chamadas). */
  errorRate: number | null;
  /** Mediana da duração, em ms (null sem durações). */
  medianMs: number | null;
  perDay: DailyPoint[];
  /** Porcentagem de falhas por dia (0 em dias sem chamada). */
  errorRatePerDay: DailyPoint[];
};

export function requestStats(rows: RequestRow[], days: string[]): RequestStats {
  const inRange = new Set(days);
  const kept = rows.filter((r) => inRange.has(dayKey(Date.parse(r.created_at))));
  const perDay = countByDay(
    kept.map((r) => r.created_at),
    days,
  );
  const failedPerDay = countByDay(
    kept.filter(requestFailed).map((r) => r.created_at),
    days,
  );
  const failed = kept.filter(requestFailed).length;
  const durations = kept
    .map((r) => r.duration_ms)
    .filter((d): d is number => typeof d === "number" && d >= 0)
    .sort((a, b) => a - b);
  const mid = Math.floor(durations.length / 2);
  const medianMs = durations.length === 0 ? null : durations.length % 2 ? durations[mid] : Math.round((durations[mid - 1] + durations[mid]) / 2);
  return {
    total: kept.length,
    failed,
    errorRate: kept.length ? (failed / kept.length) * 100 : null,
    medianMs,
    perDay,
    errorRatePerDay: perDay.map((p, i) => ({ day: p.day, value: p.value ? (failedPerDay[i].value / p.value) * 100 : 0 })),
  };
}

/** Média dos valores (null sem valores). */
export function average(points: DailyPoint[]): number | null {
  return points.length ? points.reduce((a, p) => a + p.value, 0) / points.length : null;
}

export type HealthStatus = "ok" | "atencao" | "critico";
const RANK: Record<HealthStatus, number> = { ok: 0, atencao: 1, critico: 2 };

export type SnapshotRow = { environment_id: string; collected_at: string; status: HealthStatus };

/**
 * Mapa de saúde: para cada ambiente e dia, a PIOR situação entre as coletas do dia (null: sem
 * coleta). Um dia crítico às 10 h não some porque às 18 h estava saudável.
 */
export function healthGrid(rows: SnapshotRow[], environmentIds: string[], days: string[]): Map<string, (HealthStatus | null)[]> {
  const grid = new Map(environmentIds.map((id) => [id, days.map(() => null as HealthStatus | null)]));
  const index = new Map(days.map((d, i) => [d, i]));
  for (const r of rows) {
    const cells = grid.get(r.environment_id);
    const i = index.get(dayKey(Date.parse(r.collected_at)));
    if (!cells || i === undefined) continue;
    const cur = cells[i];
    if (cur === null || RANK[r.status] > RANK[cur]) cells[i] = r.status;
  }
  return grid;
}

/** "Bom dia", "Boa tarde" ou "Boa noite" pela hora em São Paulo. */
export function greeting(now: number): string {
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: DASHBOARD_TZ, hour: "numeric", hourCycle: "h23" }).format(new Date(now)));
  if (hour >= 5 && hour < 12) return "Bom dia";
  if (hour >= 12 && hour < 18) return "Boa tarde";
  return "Boa noite";
}
