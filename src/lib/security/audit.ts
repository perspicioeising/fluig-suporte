import "server-only";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Trilha de auditoria (migration 0016): quem fez o quê, em qual ambiente. Gravada com service role
 * (o navegador não grava nem apaga); owner/admin do workspace leem. Nunca guarda segredos: o
 * `detail` leva só identificadores e nomes (ex.: número da solicitação, dataset, intervalo).
 * Falha silenciosa: a auditoria nunca derruba a ação do usuário.
 */
export type AuditAction =
  | "environment.create"
  | "environment.update"
  | "environment.delete"
  | "credentials.save"
  | "credentials.clear"
  | "portal_credentials.save"
  | "portal_credentials.clear"
  | "portal_credentials.copy"
  | "monitoring.interval"
  | "inspector.request"
  | "inspector.dataset"
  | "inspector.dataset.scan"
  | "inspector.dataset.explain"
  | "log.download"
  | "staff.access"
  | "staff.join"
  | "workspace.create"
  | "member.add"
  | "member.invite_resend"
  | "member.role"
  | "member.remove"
  | "member.transfer"
  | "invite.create"
  | "invite.revoke"
  | "invite.accept"
  | "environment.move"
  | "workspace.update"
  | "workspace.delete"
  | "widget_token.create"
  | "widget_token.revoke"
  | "feedback.review";

const SECRET_KEY = /pass|senha|secret|token|key|cookie|authorization/i;

function clean(detail: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(detail)) {
    if (SECRET_KEY.test(k)) continue;
    out[k] = typeof v === "string" ? v.slice(0, 300) : v;
  }
  return out;
}

async function clientIp(): Promise<string | null> {
  try {
    const h = await headers();
    return (h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null)?.slice(0, 64) ?? null;
  } catch {
    return null;
  }
}

export async function audit(event: {
  workspaceId: string;
  userId: string | null;
  action: AuditAction;
  environmentId?: string | null;
  detail?: Record<string, unknown>;
}): Promise<void> {
  try {
    await createAdminClient()
      .from("audit_events")
      .insert({
        workspace_id: event.workspaceId,
        user_id: event.userId,
        environment_id: event.environmentId ?? null,
        action: event.action,
        detail: clean(event.detail ?? {}),
        ip: await clientIp(),
      });
  } catch {
    /* sem a migration 0016 ou banco fora: não bloqueia a ação */
  }
}
