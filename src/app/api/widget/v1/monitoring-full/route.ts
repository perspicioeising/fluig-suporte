import { createAdminClient } from "@/lib/supabase/admin";
import { loadPortalCredentials } from "@/modules/environments/runtime";
import { collectReport } from "@/modules/monitoring/fetch";
import { recordAndLoadTrend, type TrendResult } from "@/modules/monitoring/history";
import { normalizeInterval } from "@/modules/monitoring/schedule";
import { authenticateWidget, widgetJson } from "@/modules/widget-api/auth";
import { trimTrendForWidget } from "@/modules/widget-api/monitoring-view";

export const maxDuration = 60;

/**
 * Monitoramento completo para o widget do Fluig: a mesma coleta da tela do Fluig Hubble (somente leitura,
 * com o acesso ao portal do ambiente do token), gravada no histórico, e o histórico recente para a
 * linha do tempo. Mesmo formato do refreshMonitoring do Fluig Hubble.
 */
export async function GET(request: Request) {
  const auth = await authenticateWidget(request, "widgetMonitoring");
  if (auth instanceof Response) return auth;
  const { env } = auth;
  const creds = await loadPortalCredentials(env);
  if (!creds.ok) return widgetJson({ error: creds.error }, creds.status);
  const outcome = await collectReport(env, creds.credentials);
  if (!outcome.ok) return widgetJson({ error: outcome.error }, outcome.status);
  let trend: TrendResult;
  try {
    trend = trimTrendForWidget(await recordAndLoadTrend(createAdminClient(), env, outcome.snapshot));
  } catch {
    trend = { available: false, reason: "Não foi possível ler o histórico de métricas." };
  }
  // Intervalo da coleta agendada (só informação; sem a migration 0013, o widget mostra sem o intervalo).
  const { data: row } = await createAdminClient().from("fluig_environments").select("monitoring_interval_minutes").eq("id", env.id).maybeSingle();
  const intervalMinutes = row ? normalizeInterval((row as { monitoring_interval_minutes: unknown }).monitoring_interval_minutes) : null;
  return widgetJson({ snapshot: outcome.snapshot, environmentName: outcome.environmentName, durationMs: outcome.durationMs, trend, intervalMinutes });
}
