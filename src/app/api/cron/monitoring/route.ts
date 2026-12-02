import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadPortalCredentials, type RunnableEnvironment } from "@/modules/environments/runtime";
import { collectReport } from "@/modules/monitoring/fetch";
import { loadTrendPoints, recordAndLoadTrend } from "@/modules/monitoring/history";
import { notifyAlerts, sendGoogleChat } from "@/modules/monitoring/notify";
import { isCollectionDue, normalizeInterval } from "@/modules/monitoring/schedule";
import { projectDiskFull } from "@/modules/monitoring/trend";
import { weeklyMessage, weeklySection } from "@/modules/monitoring/weekly-report";

/**
 * Coleta agendada (pg_cron do Supabase, migrations 0010 e 0013) que alimenta o histórico de métricas
 * dos ambientes Basic ativos e dispara os avisos. O cron chama a cada 15 min; cada ambiente é
 * coletado no próprio intervalo (15, 30 ou 60 min). Com `?resumo=semanal`, envia o resumo da semana
 * ao Google Chat. Só leitura no Fluig. Protegida por CRON_SECRET ("Authorization: Bearer <segredo>").
 */
export const maxDuration = 60;

const MAX_ENVIRONMENTS = 25;
const BUDGET_MS = 50_000;
const WEEK_MS = 7 * 86_400_000;

function authorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const given = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

type Env = RunnableEnvironment & { monitoring_interval_minutes?: number | null };

const BASE_SELECT = "id, workspace_id, name, base_url, auth_type, allow_write_methods";

/**
 * Ambientes ativos com acesso ao portal: Basic com credencial ou qualquer tipo com as credenciais do
 * portal (migration 0014). Sem a 0014, só Basic; sem a 0013, todos ficam com 60 min.
 */
async function listEnvironments(admin: ReturnType<typeof createAdminClient>) {
  const run = (columns: string, portal: boolean) => {
    const q = admin.from("fluig_environments").select(columns).eq("is_active", true);
    return (portal
      ? q.or("and(auth_type.eq.basic,encrypted_credentials.not.is.null),encrypted_portal_credentials.not.is.null")
      : q.eq("auth_type", "basic").not("encrypted_credentials", "is", null)
    )
      .order("name")
      .limit(MAX_ENVIRONMENTS);
  };
  let res = await run(`${BASE_SELECT}, monitoring_interval_minutes`, true);
  if (res.error) res = await run(`${BASE_SELECT}, monitoring_interval_minutes`, false);
  if (res.error) res = await run(BASE_SELECT, false);
  return { envs: (res.data ?? []) as unknown as Env[], error: res.error };
}

async function lastCollectedAt(admin: ReturnType<typeof createAdminClient>, environmentId: string): Promise<number | null> {
  const { data } = await admin
    .from("monitoring_snapshots")
    .select("collected_at")
    .eq("environment_id", environmentId)
    .order("collected_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data?.collected_at ? Date.parse(data.collected_at as string) : null;
}

const noStore = { headers: { "Cache-Control": "no-store" } };

export async function GET(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });

  const admin = createAdminClient();
  const { envs, error } = await listEnvironments(admin);
  if (error) return NextResponse.json({ error: "Não foi possível listar os ambientes." }, { status: 500 });

  if (request.nextUrl.searchParams.get("resumo") === "semanal") return weekly(admin, envs);

  const started = Date.now();
  let collected = 0;
  let failed = 0;
  let skipped = 0;
  let notDue = 0;
  let notified = 0;
  for (const env of envs) {
    if (Date.now() - started > BUDGET_MS) {
      skipped++;
      continue;
    }
    try {
      if (!isCollectionDue(await lastCollectedAt(admin, env.id), Date.now(), normalizeInterval(env.monitoring_interval_minutes))) {
        notDue++;
        continue;
      }
      const creds = await loadPortalCredentials(env);
      if (!creds.ok) {
        failed++;
        continue;
      }
      const outcome = await collectReport(env, creds.credentials);
      if (!outcome.ok) {
        failed++;
        continue;
      }
      const trend = await recordAndLoadTrend(admin, env, outcome.snapshot, "agendada");
      if (trend.available) collected++;
      else failed++;
      const sent = await notifyAlerts(
        env,
        outcome.snapshot,
        trend.available ? projectDiskFull(trend.points) : null,
        trend.available ? trend.previous : null,
      ).catch(() => null);
      notified += sent?.created ?? 0;
    } catch {
      failed++;
    }
  }

  // Resposta sem nomes nem URLs de ambientes (o log da plataforma não precisa disso).
  return NextResponse.json({ collected, notDue, failed, skipped, notified }, noStore);
}

/** Resumo dos últimos 7 dias de cada ambiente, numa única mensagem do Google Chat. */
async function weekly(admin: ReturnType<typeof createAdminClient>, envs: Env[]) {
  const to = Date.now();
  const from = to - WEEK_MS;
  const sections: string[] = [];
  for (const env of envs) {
    const loaded = await loadTrendPoints(admin, env.id, from);
    const { count } = await admin
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("environment_id", env.id)
      .gte("created_at", new Date(from).toISOString());
    sections.push(weeklySection(env.name, loaded.ok ? loaded.points : [], count ?? 0));
  }
  if (sections.length === 0) return NextResponse.json({ weekly: false, reason: "sem ambientes" }, noStore);
  const appUrl = process.env.APP_URL ? `${process.env.APP_URL.replace(/\/+$/, "")}/monitoramento` : null;
  const sent = await sendGoogleChat(weeklyMessage(sections, from, to, appUrl));
  return NextResponse.json({ weekly: sent, environments: sections.length }, noStore);
}
