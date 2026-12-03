import "server-only";
import { createClient } from "@/lib/supabase/server";

export type WidgetTokenRow = {
  id: string;
  environment_id: string;
  label: string;
  token_prefix: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
};

/** Tokens do widget visíveis ao usuário (RLS: owner/admin). Sem a migration 0019: null (painel some). */
export async function listWidgetTokens(): Promise<WidgetTokenRow[] | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("widget_tokens")
    .select("id, environment_id, label, token_prefix, created_at, last_used_at, revoked_at")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) return null;
  return (data ?? []) as WidgetTokenRow[];
}
