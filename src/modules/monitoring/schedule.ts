/** Intervalos de coleta agendada por ambiente, em minutos (coluna monitoring_interval_minutes). */
export const MONITORING_INTERVALS = [3, 5, 15, 30, 60] as const;
export type MonitoringInterval = (typeof MONITORING_INTERVALS)[number];
export const DEFAULT_INTERVAL: MonitoringInterval = 15;
export const INTERVAL_LABEL: Record<MonitoringInterval, string> = { 3: "3 minutos", 5: "5 minutos", 15: "15 minutos", 30: "30 minutos", 60: "1 hora" };
/** Intervalos que exigem a migration 0028 (o banco antigo só aceita 15, 30 e 60). */
export const SHORT_INTERVALS: readonly MonitoringInterval[] = [3, 5];
export function normalizeInterval(v: unknown): MonitoringInterval {
  const n = Number(v);
  return (MONITORING_INTERVALS as readonly number[]).includes(n) ? (n as MonitoringInterval) : DEFAULT_INTERVAL;
}
/**
 * Folga para o cron (que roda a cada minuto, com segundos de variação) e para a coleta, que pode
 * levar dezenas de segundos: 25% do intervalo, entre 30 s e 4 min. Sem ela, um ciclo seria pulado.
 */
export function toleranceMs(intervalMinutes: MonitoringInterval): number {
  return Math.min(4 * 60_000, Math.max(30_000, intervalMinutes * 60_000 * 0.25));
}
/** Hora de coletar este ambiente? Conta qualquer coleta guardada (agendada ou aberta na tela). */
export function isCollectionDue(lastCollectedAt: number | null, now: number, intervalMinutes: MonitoringInterval): boolean {
  if (lastCollectedAt === null) return true;
  return now - lastCollectedAt >= intervalMinutes * 60_000 - toleranceMs(intervalMinutes);
}
/** Menor distância entre duas coletas agendadas gravadas no histórico (o mesmo critério do "devido"). */
export function minScheduledGapMs(intervalMinutes: MonitoringInterval): number {
  return intervalMinutes * 60_000 - toleranceMs(intervalMinutes);
}
