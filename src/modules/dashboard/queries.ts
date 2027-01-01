import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { getActiveWorkspace } from "@/lib/workspace";
import { hasPortalAccess } from "@/modules/environments/constants";
import { listEnvironments } from "@/modules/environments/queries";
import { latestSnapshots } from "@/modules/monitoring/queries";
import { countByDay, healthGrid, lastDays, requestStats, type DailyPoint, type HealthStatus, type RequestRow, type RequestStats, type SnapshotRow } from "./stats";

/** Período dos indicadores de atividade. */
export const ACTIVITY_DAYS = 14;
/** Período do mapa de saúde (o mesmo da última coleta considerada no Monitoramento). */
export const HEALTH_DAYS = 7;
/** Teto de linhas lidas por consulta (o painel resume; o detalhe fica no Histórico). */
const MAX_ROWS = 10_000;

const hostOf = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

/** Ambientes monitoráveis (ativos e com acesso ao portal) e a última coleta de cada um. Uma vez por requisição. */
export const loadMonitored = cache(async () => {
  const environments = (await listEnvironments()).filter((e) => e.is_active && hasPortalAccess(e));
  const overview = await latestSnapshots(environments.map((e) => e.id));
  return {
    environments: environments.map((e) => ({ id: e.id, name: e.name, host: hostOf(e.base_url), client: e.workspace_name ?? null })),
    overview,
  };
});

export type Activity = {
  days: string[];
  /** Null quando a consulta falhou (ex.: tabela ausente): o cartão mostra "sem dados". */
  requests: RequestStats | null;
  assistant: { total: number; perDay: DailyPoint[] } | null;
};

/** Atividade do workspace ativo nos últimos dias: chamadas de API pelo Fluig Hubble e respostas do assistente. */
export async function loadActivity(now: number): Promise<Activity> {
  const days = lastDays(now, ACTIVITY_DAYS);
  const workspace = await getActiveWorkspace();
  if (!workspace) return { days, requests: null, assistant: null };
  const supabase = await createClient();
  // Um dia a mais de folga: o corte exato por dia é feito no fuso de São Paulo, nas contas.
  const since = new Date(now - (ACTIVITY_DAYS + 1) * 86_400_000).toISOString();
  const [req, ai] = await Promise.all([
    supabase
      .from("request_history")
      .select("created_at, status_code, error, duration_ms")
      .eq("workspace_id", workspace.workspaceId)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(MAX_ROWS),
    supabase
      .from("ai_messages")
      .select("created_at")
      .eq("workspace_id", workspace.workspaceId)
      .eq("role", "assistant")
      .gte("created_at", since)
      .limit(MAX_ROWS),
  ]);
  const assistantPerDay = ai.error ? null : countByDay((ai.data ?? []).map((r) => r.created_at as string), days);
  return {
    days,
    requests: req.error ? null : requestStats((req.data ?? []) as RequestRow[], days),
    assistant: assistantPerDay ? { total: assistantPerDay.reduce((a, p) => a + p.value, 0), perDay: assistantPerDay } : null,
  };
}

export type HealthMap = { days: string[]; rows: { id: string; name: string; client: string | null; cells: (HealthStatus | null)[] }[] } | null;

/** Mapa de saúde dos últimos dias (pior situação por ambiente e dia). Null sem a migration do histórico. */
export async function loadHealthMap(now: number): Promise<HealthMap> {
  const { environments } = await loadMonitored();
  const days = lastDays(now, HEALTH_DAYS);
  if (environments.length === 0) return { days, rows: [] };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("monitoring_snapshots")
    .select("environment_id, collected_at, status")
    .in(
      "environment_id",
      environments.map((e) => e.id),
    )
    .gte("collected_at", new Date(now - (HEALTH_DAYS + 1) * 86_400_000).toISOString())
    .order("collected_at", { ascending: false })
    .limit(MAX_ROWS);
  if (error) return null;
  const grid = healthGrid((data ?? []) as SnapshotRow[], environments.map((e) => e.id), days);
  return { days, rows: environments.map((e) => ({ id: e.id, name: e.name, client: e.client, cells: grid.get(e.id) ?? [] })) };
}
