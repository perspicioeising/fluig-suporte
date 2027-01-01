import { createAdminClient } from "@/lib/supabase/admin";
import { loadPortalCredentials } from "@/modules/environments/runtime";
import { collectReport } from "@/modules/monitoring/fetch";
import { recordAndLoadTrend } from "@/modules/monitoring/history";
import { projectDiskFull, type DiskProjection, type TrendPoint } from "@/modules/monitoring/trend";
import { authenticateWidget, widgetJson } from "@/modules/widget-api/auth";
import { toWidgetMonitoring } from "@/modules/widget-api/monitoring-view";

export const maxDuration = 60;

/**
 * Monitoramento para o widget do Fluig: coleta ao vivo do ambiente do token (mesma coleta da tela do
 * Fluig Hubble, somente leitura), grava no histórico e devolve o resumo com as últimas 24 h.
 */
export async function GET(request: Request) {
  const auth = await authenticateWidget(request, "widgetMonitoring");
  if (auth instanceof Response) return auth;
  const { env } = auth;

  const creds = await loadPortalCredentials(env);
  if (!creds.ok) return widgetJson({ error: creds.error }, creds.status);
  const outcome = await collectReport(env, creds.credentials);
  if (!outcome.ok) return widgetJson({ error: outcome.error }, outcome.status);

  let points: TrendPoint[] = [];
  let projection: DiskProjection | null = null;
  try {
    const trend = await recordAndLoadTrend(createAdminClient(), env, outcome.snapshot);
    if (trend.available) {
      points = trend.points;
      projection = projectDiskFull(trend.points);
    }
  } catch {
    /* sem histórico: o widget mostra só a coleta atual */
  }

  return widgetJson({ monitoring: toWidgetMonitoring({ environment: env.name, snapshot: outcome.snapshot, points, projection }) });
}
