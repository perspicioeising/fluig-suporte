import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { MonitoringSnapshot } from "./analysis";
import { minScheduledGapMs, type MonitoringInterval } from "./schedule";
import { pointFromSnapshot, thinPoints, type TrendPoint } from "./trend";

/** Coletas manuais mais próximas que isso não são gravadas (a atualização automática roda a cada 30 s). */
const MIN_INTERVAL_MS = 15 * 60_000;
const HISTORY_DAYS = 30;
/** Linhas por página (limite de uma consulta no Supabase/PostgREST). */
const PAGE_SIZE = 1000;
/** 30 dias com coleta a cada 3 min dá 14.400 coletas; o teto cobre isso e as manuais. */
const MAX_ROWS = 15_000;

/** `previous`: última coleta guardada antes desta (null se é a primeira). */
export type TrendResult = { available: true; points: TrendPoint[]; previous?: TrendPoint | null } | { available: false; reason: string };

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
/** Migration 20261209000018. */
const JVM_COLUMNS = "jvm_heap_used, non_heap_used, jvm_heap_max, cluster_node";
/** Migration 20261219000021. */
const RUNTIME_COLUMNS = "jvm_started_at";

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
  jvm_heap_used?: number | null;
  non_heap_used?: number | null;
  jvm_heap_max?: number | null;
  cluster_node?: string | null;
  jvm_started_at?: string | null;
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
    jvmHeapUsed: num(r.jvm_heap_used),
    nonHeapUsed: num(r.non_heap_used),
    jvmHeapMax: num(r.jvm_heap_max),
    clusterNode: r.cluster_node ?? null,
    startedAt: r.jvm_started_at ? Date.parse(r.jvm_started_at) : null,
  };
}

/** Quanto do histórico o banco suporta: base (0008), timeline (0012), jvm (0018) ou runtime (0021). */
type Level = "base" | "timeline" | "jvm" | "runtime";
type Loaded = { ok: true; points: TrendPoint[]; level: Level } | { ok: false; reason: string };

/** Coletas de um ambiente desde `sinceMs`, em ordem cronológica. Degrada sem a migration 0012. */
export async function loadTrendPoints(
  supabase: SupabaseClient,
  environmentId: string,
  sinceMs: number,
  /** Teto de linhas lidas (a coleta agendada só precisa das mais recentes). */
  maxRows = MAX_ROWS,
): Promise<Loaded> {
  const since = new Date(sinceMs).toISOString();
  // Lê em páginas, das mais recentes para as mais antigas, até cobrir o período ou o teto.
  const query = async (columns: string): Promise<{ data: unknown[] | null; error: { code?: string; message?: string } | null }> => {
    const rows: unknown[] = [];
    for (let from = 0; from < maxRows; from += PAGE_SIZE) {
      const to = Math.min(from + PAGE_SIZE, maxRows) - 1;
      const { data, error } = await supabase
        .from("monitoring_snapshots")
        .select(columns)
        .eq("environment_id", environmentId)
        .gte("collected_at", since)
        .order("collected_at", { ascending: false })
        .range(from, to);
      if (error) return { data: null, error };
      rows.push(...(data ?? []));
      if (!data || data.length < to - from + 1) break;
    }
    return { data: rows, error: null };
  };

  let level: Level = "runtime";
  let { data, error } = await query(`${BASE_COLUMNS}, ${TIMELINE_COLUMNS}, ${JVM_COLUMNS}, ${RUNTIME_COLUMNS}`);
  if (error && isMissingColumn(error) && !isMissingTable(error)) {
    level = "jvm";
    ({ data, error } = await query(`${BASE_COLUMNS}, ${TIMELINE_COLUMNS}, ${JVM_COLUMNS}`));
  }
  if (error && isMissingColumn(error) && !isMissingTable(error)) {
    level = "timeline";
    ({ data, error } = await query(`${BASE_COLUMNS}, ${TIMELINE_COLUMNS}`));
  }
  if (error && isMissingColumn(error) && !isMissingTable(error)) {
    level = "base";
    ({ data, error } = await query(BASE_COLUMNS));
  }
  if (error) return { ok: false, reason: isMissingTable(error) ? MISSING : "Não foi possível ler o histórico de métricas." };
  // Busca as mais recentes e devolve em ordem cronológica; períodos longos são rarefeitos (picos ficam).
  return { ok: true, points: thinPoints(((data ?? []) as unknown as Row[]).map(toPoint).reverse()), level };
}

/** Grava a coleta (com intervalo mínimo por ambiente) e devolve o histórico dos últimos 30 dias. */
export async function recordAndLoadTrend(
  supabase: SupabaseClient,
  env: { id: string; workspace_id: string },
  snapshot: MonitoringSnapshot,
  source: "manual" | "agendada" = "manual",
  /** Intervalo do ambiente: a coleta agendada é gravada quando ele passou (3 min a 1 h). */
  intervalMinutes: MonitoringInterval = 15,
): Promise<TrendResult> {
  // A agendada roda até a cada minuto: lê só as coletas mais recentes (projeção e "anterior").
  const loaded = await loadTrendPoints(supabase, env.id, Date.now() - HISTORY_DAYS * 86_400_000, source === "agendada" ? PAGE_SIZE : MAX_ROWS);
  if (!loaded.ok) return { available: false, reason: loaded.reason };
  const { points, level } = loaded;
  const current = pointFromSnapshot(snapshot);
  const last = points[points.length - 1];
  const previous = last ?? null;

  const minInterval = source === "agendada" ? minScheduledGapMs(intervalMinutes) : MIN_INTERVAL_MS;
  if (!last || current.at - last.at >= minInterval) {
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
    const timeline =
      level === "base"
        ? base
        : {
            ...base,
            heap_peak: current.heapPeak,
            metaspace_used: current.metaspaceUsed,
            metaspace_max: current.metaspaceMax,
            threads_peak: current.threadsPeak,
            health_ms: current.healthMs,
          };
    const jvm =
      level === "jvm" || level === "runtime"
        ? {
            ...timeline,
            jvm_heap_used: current.jvmHeapUsed ?? null,
            non_heap_used: current.nonHeapUsed ?? null,
            jvm_heap_max: current.jvmHeapMax ?? null,
            cluster_node: current.clusterNode ?? null,
          }
        : timeline;
    const row =
      level === "runtime"
        ? { ...jvm, jvm_started_at: current.startedAt ? new Date(current.startedAt).toISOString() : null }
        : jvm;
    const { error: insertError } = await supabase.from("monitoring_snapshots").insert(row);
    // Sem permissão de gravar (ex.: viewer) o histórico ainda é exibido.
    if (!insertError) points.push(current);
  } else {
    // Dentro do intervalo mínimo: mostra o ponto atual sem gravar.
    points.push(current);
  }
  return { available: true, points, previous };
}
