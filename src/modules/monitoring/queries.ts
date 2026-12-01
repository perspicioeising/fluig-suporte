import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { MonitoringStatus } from "./analysis";

export type EnvironmentOverview = {
  environmentId: string;
  collectedAt: string;
  status: MonitoringStatus;
  diskPct: number | null;
  alerts: number;
  servicesFailing: number | null;
};

/**
 * Última coleta guardada de cada ambiente (para o semáforo de todos os ambientes), sem chamar o Fluig.
 * Sem a migration do histórico, devolve lista vazia.
 */
export async function latestSnapshots(environmentIds: string[]): Promise<EnvironmentOverview[]> {
  if (environmentIds.length === 0) return [];
  const supabase = await createClient();
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const { data, error } = await supabase
    .from("monitoring_snapshots")
    .select("environment_id, collected_at, status, disk_used, disk_total, alerts, services_failing")
    .in("environment_id", environmentIds)
    .gte("collected_at", since)
    .order("collected_at", { ascending: false })
    .limit(environmentIds.length * 50);
  if (error) return [];
  const seen = new Map<string, EnvironmentOverview>();
  for (const r of data ?? []) {
    const id = r.environment_id as string;
    if (seen.has(id)) continue;
    const used = r.disk_used === null ? null : Number(r.disk_used);
    const total = r.disk_total === null ? null : Number(r.disk_total);
    seen.set(id, {
      environmentId: id,
      collectedAt: r.collected_at as string,
      status: r.status as MonitoringStatus,
      diskPct: used !== null && total ? (used / total) * 100 : null,
      alerts: Number(r.alerts ?? 0),
      servicesFailing: r.services_failing === null ? null : Number(r.services_failing),
    });
  }
  return [...seen.values()];
}
