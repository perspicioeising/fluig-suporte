/** Intervalos de coleta agendada por ambiente, em minutos (coluna monitoring_interval_minutes). */
export const MONITORING_INTERVALS = [15, 30, 60] as const;
export type MonitoringInterval = (typeof MONITORING_INTERVALS)[number];
export const DEFAULT_INTERVAL: MonitoringInterval = 15;
export const INTERVAL_LABEL: Record<MonitoringInterval, string> = { 15: "15 minutos", 30: "30 minutos", 60: "1 hora" };

/** O cron roda a cada 15 min, com alguns segundos de variação: esta folga evita pular um ciclo. */
const TOLERANCE_MS = 4 * 60_000;

export function normalizeInterval(v: unknown): MonitoringInterval {
  const n = Number(v);
  return (MONITORING_INTERVALS as readonly number[]).includes(n) ? (n as MonitoringInterval) : DEFAULT_INTERVAL;
}

/** Hora de coletar este ambiente? Conta qualquer coleta guardada (agendada ou aberta na tela). */
export function isCollectionDue(lastCollectedAt: number | null, now: number, intervalMinutes: MonitoringInterval): boolean {
  if (lastCollectedAt === null) return true;
  return now - lastCollectedAt >= intervalMinutes * 60_000 - TOLERANCE_MS;
}
