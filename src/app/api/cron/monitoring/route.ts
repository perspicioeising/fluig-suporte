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
 * coletado no próprio intervalo (3, 5, 15, 30 ou 60 min; com a migration 0028 o cron roda a cada minuto). Com `?resumo=semanal`, envia o resumo da semana
 * ao Google Chat. Só leitura no Fluig. Protegida por CRON_SECRET ("Authorization: Bearer <segredo>").
 */
export const maxDuration = 60;

const MAX_ENVIRONMENTS = 25;
/** Tempo total de trabalho: a resposta sai antes do limite da função (maxDuration). */
const BUDGET_MS = 50_000;
/** Uma coleta lenta pode levar dezenas de segundos: não começa outra nos últimos 10 s. */
const START_MARGIN_MS = 10_000;
/** Ambientes coletados ao mesmo tempo (cada um faz poucas chamadas ao próprio Fluig). */
const CONCURRENCY = 3;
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
  const deadline = started + BUDGET_MS;
  const counts = { collected: 0, notDue: 0, failed: 0, skipped: 0, notified: 0 };
  const queue = [...envs];
  let inFlight = 0;

  /** Coleta de um ambiente (só leitura no Fluig); o resultado entra nos contadores. */
  async function collectOne(env: Env) {
    try {
      const interval = normalizeInterval(env.monitoring_interval_minutes);
      if (!isCollectionDue(await lastCollectedAt(admin, env.id), Date.now(), interval)) {
        counts.notDue++;
        return;
      }
      const creds = await loadPortalCredentials(env);
      if (!creds.ok) {
        counts.failed++;
        return;
      }
      const outcome = await collectReport(env, creds.credentials);
      if (!outcome.ok) {
        counts.failed++;
        return;
      }
      const trend = await recordAndLoadTrend(admin, env, outcome.snapshot, "agendada", interval);
      if (trend.available) counts.collected++;
      else counts.failed++;
      const sent = await notifyAlerts(
        env,
        outcome.snapshot,
        trend.available ? projectDiskFull(trend.points) : null,
        trend.available ? trend.previous : null,
      ).catch(() => null);
      counts.notified += sent?.created ?? 0;
    } catch {
      counts.failed++;
    }
  }

  // Vários ambientes ao mesmo tempo; nenhuma coleta nova começa perto do fim do orçamento.
  async function worker() {
    while (queue.length > 0) {
      if (Date.now() > deadline - START_MARGIN_MS) {
        counts.skipped += queue.length;
        queue.length = 0;
        return;
      }
      const env = queue.shift()!;
      inFlight++;
      await collectOne(env);
      inFlight--;
    }
  }
  const all = Promise.all(Array.from({ length: Math.min(CONCURRENCY, envs.length) }, worker));
  // Responde até o fim do orçamento mesmo com coleta lenta em andamento (antes estourava os 60 s
  // da função e o cron recebia 504). O que não terminou volta a ser devido na próxima execução.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const outOfTime = new Promise<"tempo">((resolve) => {
    timer = setTimeout(() => resolve("tempo"), Math.max(0, deadline - Date.now()));
  });
  const finished = await Promise.race([all.then(() => "ok" as const), outOfTime]);
  clearTimeout(timer);
  const pending = finished === "tempo" ? inFlight : 0;

  // Resposta sem nomes nem URLs de ambientes (o log da plataforma não precisa disso).
  return NextResponse.json({ ...counts, pending }, noStore);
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
