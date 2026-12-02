import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export type AuditRow = {
  id: string;
  createdAt: string;
  action: string;
  environmentId: string | null;
  user: string | null;
  detail: Record<string, unknown>;
};

/**
 * Últimos eventos de auditoria visíveis ao usuário. O RLS só devolve linhas para owner/admin do
 * workspace. Nomes de quem fez vêm do perfil (service role, só e-mail), depois da checagem do RLS.
 * Null quando a migration 0016 não foi aplicada ou o usuário não é admin (nada a mostrar).
 */
export async function listAuditEvents(limit = 50): Promise<AuditRow[] | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("audit_events")
    .select("id, created_at, action, environment_id, user_id, detail")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error || !data || data.length === 0) return error ? null : [];
  const ids = [...new Set(data.map((r) => r.user_id as string | null).filter((v): v is string => !!v))];
  const emails = new Map<string, string>();
  if (ids.length) {
    const { data: profiles } = await createAdminClient().from("profiles").select("id, email, full_name").in("id", ids);
    for (const p of profiles ?? []) emails.set(p.id as string, ((p.full_name as string | null) || (p.email as string | null) || "") as string);
  }
  return data.map((r) => ({
    id: r.id as string,
    createdAt: r.created_at as string,
    action: r.action as string,
    environmentId: (r.environment_id as string | null) ?? null,
    user: r.user_id ? emails.get(r.user_id as string) || null : null,
    detail: (r.detail as Record<string, unknown>) ?? {},
  }));
}
