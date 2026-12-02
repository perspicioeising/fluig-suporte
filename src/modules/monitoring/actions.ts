"use server";

import * as z from "zod";
import { createClient } from "@/lib/supabase/server";
import { audit } from "@/lib/security/audit";
import { fetchMonitoringReport, type MonitoringOutcome } from "./fetch";
import { MONITORING_INTERVALS, normalizeInterval, type MonitoringInterval } from "./schedule";

/** Coleta o relatório de monitoramento do ambiente escolhido. Entrada validada no servidor. */
export async function refreshMonitoring(environmentId: string): Promise<MonitoringOutcome> {
  const id = z.uuid().safeParse(environmentId);
  if (!id.success) return { ok: false, status: 400, error: "Ambiente inválido." };
  return fetchMonitoringReport(id.data);
}

export type IntervalState =
  | { available: true; minutes: MonitoringInterval; canEdit: boolean }
  | { available: false; reason: string };

const MISSING = "Para escolher o intervalo, aplique a migration 20261205000013_monitoring_interval_weekly.sql.";

/** Intervalo da coleta agendada do ambiente e se o usuário pode alterar (owner/admin). */
export async function getMonitoringInterval(environmentId: string): Promise<IntervalState> {
  const id = z.uuid().safeParse(environmentId);
  if (!id.success) return { available: false, reason: "Ambiente inválido." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("fluig_environments")
    .select("workspace_id, monitoring_interval_minutes")
    .eq("id", id.data)
    .maybeSingle();
  if (error || !data) return { available: false, reason: error ? MISSING : "Ambiente não encontrado." };
  const { data: canEdit } = await supabase.rpc("has_workspace_role", { ws: data.workspace_id, allowed_roles: ["owner", "admin"] });
  return { available: true, minutes: normalizeInterval(data.monitoring_interval_minutes), canEdit: !!canEdit };
}

/** Altera o intervalo. RLS (environments_update) e o grant da coluna limitam a owner/admin. */
export async function setMonitoringInterval(environmentId: string, minutes: number): Promise<{ ok: boolean; error?: string }> {
  const parsed = z
    .object({ id: z.uuid(), minutes: z.union(MONITORING_INTERVALS.map((m) => z.literal(m)) as [z.ZodLiteral<15>, z.ZodLiteral<30>, z.ZodLiteral<60>]) })
    .safeParse({ id: environmentId, minutes });
  if (!parsed.success) return { ok: false, error: "Intervalo inválido." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("fluig_environments")
    .update({ monitoring_interval_minutes: parsed.data.minutes })
    .eq("id", parsed.data.id)
    .select("id, workspace_id");
  if (error) return { ok: false, error: /column/i.test(error.message) ? MISSING : "Não foi possível salvar o intervalo." };
  if (!data || data.length === 0) return { ok: false, error: "Só owner ou admin do workspace podem alterar o intervalo." };
  const { data: auth } = await supabase.auth.getUser();
  await audit({
    workspaceId: data[0].workspace_id as string,
    userId: auth.user?.id ?? null,
    environmentId: parsed.data.id,
    action: "monitoring.interval",
    detail: { minutes: parsed.data.minutes },
  });
  return { ok: true };
}
