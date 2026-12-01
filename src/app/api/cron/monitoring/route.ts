import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadCredentials, type RunnableEnvironment } from "@/modules/environments/runtime";
import { collectReport } from "@/modules/monitoring/fetch";
import { recordAndLoadTrend } from "@/modules/monitoring/history";
import { notifyAlerts } from "@/modules/monitoring/notify";
import { projectDiskFull } from "@/modules/monitoring/trend";

/**
 * Coleta agendada (pg_cron do Supabase, ver migration 20261201000010) que alimenta o histórico de métricas de todos os ambientes Basic
 * ativos e dispara os avisos. Só leitura no Fluig. Protegida por CRON_SECRET ("Authorization: Bearer <segredo>").
 */
export const maxDuration = 60;

const MAX_ENVIRONMENTS = 25;
const BUDGET_MS = 50_000;

function authorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const given = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });

  const admin = createAdminClient();
  const { data: envs, error } = await admin
    .from("fluig_environments")
    .select("id, workspace_id, name, base_url, auth_type, allow_write_methods")
    .eq("is_active", true)
    .eq("auth_type", "basic")
    .not("encrypted_credentials", "is", null)
    .order("name")
    .limit(MAX_ENVIRONMENTS);
  if (error) return NextResponse.json({ error: "Não foi possível listar os ambientes." }, { status: 500 });

  const started = Date.now();
  let collected = 0;
  let failed = 0;
  let skipped = 0;
  let notified = 0;
  for (const env of (envs ?? []) as RunnableEnvironment[]) {
    if (Date.now() - started > BUDGET_MS) {
      skipped++;
      continue;
    }
    try {
      const creds = await loadCredentials(env);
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
      const sent = await notifyAlerts(env, outcome.snapshot, trend.available ? projectDiskFull(trend.points) : null).catch(() => null);
      notified += sent?.created ?? 0;
    } catch {
      failed++;
    }
  }

  // Resposta sem nomes nem URLs de ambientes (o log da plataforma não precisa disso).
  return NextResponse.json({ collected, failed, skipped, notified }, { headers: { "Cache-Control": "no-store" } });
}
