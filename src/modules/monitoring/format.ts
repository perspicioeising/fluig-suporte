/** Formatação (pt-BR) para o painel de monitoramento. Funções puras. */

const UNITS = ["B", "KB", "MB", "GB", "TB"] as const;

/** Bytes legíveis (base 1024), ex.: 53540372332 -> "49,9 GB". */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes)) return "—";
  let value = Math.abs(bytes);
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit++;
  }
  const digits = unit === 0 ? 0 : value >= 100 ? 0 : value >= 10 ? 1 : 2;
  const signed = bytes < 0 ? -value : value;
  return `${signed.toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits })} ${UNITS[unit]}`;
}

export function formatPct(pct: number): string {
  return `${pct.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}%`;
}

export function formatInt(n: number): string {
  return n.toLocaleString("pt-BR");
}

/** Tempo ativo em ms -> "6h 11min", "2d 3h", "45 min", "30s". */
export function formatUptime(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "—";
  const totalSeconds = Math.floor(ms / 1000);
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const totalMinutes = Math.floor(totalSeconds / 60);
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const totalHours = Math.floor(totalMinutes / 60);
  if (totalHours < 24) return `${totalHours}h ${totalMinutes % 60}min`;
  const days = Math.floor(totalHours / 24);
  return `${days}d ${totalHours % 24}h`;
}
