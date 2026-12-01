import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { MonitoringSnapshot } from "./analysis";
import { pointFromSnapshot, type TrendPoint } from "./trend";

/** Coletas manuais mais próximas que isso não são gravadas (a atualização automática roda a cada 30 s). */
const MIN_INTERVAL_MS = 15 * 60_000;
const HISTORY_DAYS = 30;
/** De hora em hora por 30 dias dá ~720 coletas; sobra espaço para as manuais. */
const MAX_POINTS = 1000;

export type TrendResult = { available: true; points: TrendPoint[] } | { available: false; reason: string };

/** Tabela ausente (migration 0008 não aplicada): o resto do Monitoramento continua funcionando. */
function isMissingTable(error: { code?: string; message?: string } | null): boolean {
  return !!error && (error.code === "42P01" || error.code === "PGRST205" || /monitoring_snapshots/.test(error.message ?? ""));
}

/** Coluna ausente (migration 0012 não aplicada): cai para os indicadores antigos. */
function isMissingColumn(error: { code?: string; message?: string } | null): boolean {
  return !!error && (error.code === "42703" || error.code === "PGRST204" || /column/i.test(error.message ?? ""));
}

const MISSING = "O histórico de métricas não está ativo: aplique a migration 20261201000008_monitoring_snapshots.sql no Supabase.";

const BASE_COLUMNS =
  "collected_at, status, heap_used, heap_max, memory_used, memory_total, disk_used, disk_total, log_size, connected_users, threads, alerts, services_failing";
const TIMELINE_COLUMNS = "heap_peak, metaspace_used, metaspace_max, threads_peak, health_ms";

type Row = {
  collected_at: string;
  status: TrendPoint["status"];
  heap_used: number | null;
  heap_max: number | null;
  memory_used: number | null;
  memory_total: number | null;
  disk_used: number | null;
  disk_total: number | null;
  log_size: number | null;
  connected_users: number | null;
  threads: number | null;
  alerts: number;
  services_failing: number | null;
  heap_peak?: number | null;
  metaspace_used?: number | null;
  metaspace_max?: number | null;
  threads_peak?: number | null;
  health_ms?: number | null;
};

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

function toPoint(r: Row): TrendPoint {
  return {
    at: Date.parse(r.collected_at),
    status: r.status,
    heapUsed: num(r.heap_used),
    heapMax: num(r.heap_max),
    memoryUsed: num(r.memory_used),
    memoryTotal: num(r.memory_total),
    diskUsed: num(r.disk_used),
    diskTotal: num(r.disk_total),
    logSize: num(r.log_size),
    users: num(r.connected_users),
    threads: num(r.threads),
    alerts: r.alerts,
    servicesFailing: num(r.services_failing),
    heapPeak: num(r.heap_peak),
    metaspaceUsed: num(r.metaspace_used),
    metaspaceMax: num(r.metaspace_max),
    threadsPeak: num(r.threads_peak),
    healthMs: num(r.health_ms),
  };
}

/** Grava a coleta (com intervalo mínimo por ambiente) e devolve o histórico dos últimos 30 dias. */
export async function recordAndLoadTrend(
  supabase: SupabaseClient,
  env: { id: string; workspace_id: string },
  snapshot: MonitoringSnapshot,
  source: "manual" | "agendada" = "manual",
): Promise<TrendResult> {
  const since = new Date(Date.now() - HISTORY_DAYS * 86_400_000).toISOString();
  const query = (columns: string) =>
    supabase
      .from("monitoring_snapshots")
      .select(columns)
      .eq("environment_id", env.id)
      .gte("collected_at", since)
      .order("collected_at", { ascending: false })
      .limit(MAX_POINTS);

  let extended = true;
  let { data, error } = await query(`${BASE_COLUMNS}, ${TIMELINE_COLUMNS}`);
  if (error && isMissingColumn(error) && !isMissingTable(error)) {
    extended = false;
    ({ data, error } = await query(BASE_COLUMNS));
  }
  if (error) return isMissingTable(error) ? { available: false, reason: MISSING } : { available: false, reason: "Não foi possível ler o histórico de métricas." };

  // Busca as mais recentes e devolve em ordem cronológica.
  const points = ((data ?? []) as unknown as Row[]).map(toPoint).reverse();
  const current = pointFromSnapshot(snapshot);
  const last = points[points.length - 1];

  if (!last || current.at - last.at >= MIN_INTERVAL_MS) {
    const base = {
      workspace_id: env.workspace_id,
      environment_id: env.id,
      collected_at: new Date(current.at).toISOString(),
      status: current.status,
      heap_used: current.heapUsed,
      heap_max: current.heapMax,
      memory_used: current.memoryUsed,
      memory_total: current.memoryTotal,
      disk_used: current.diskUsed,
      disk_total: current.diskTotal,
      log_size: current.logSize,
      connected_users: current.users,
      threads: current.threads,
      alerts: current.alerts,
      services_failing: current.servicesFailing,
      source,
    };
    const row = extended
      ? {
          ...base,
          heap_peak: current.heapPeak,
          metaspace_used: current.metaspaceUsed,
          metaspace_max: current.metaspaceMax,
          threads_peak: current.threadsPeak,
          health_ms: current.healthMs,
        }
      : base;
    const { error: insertError } = await supabase.from("monitoring_snapshots").insert(row);
    // Sem permissão de gravar (ex.: viewer) o histórico ainda é exibido.
    if (!insertError) points.push(current);
  } else {
    // Dentro do intervalo mínimo: mostra o ponto atual sem gravar.
    points.push(current);
  }
  return { available: true, points };
}
