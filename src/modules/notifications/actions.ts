"use server";

import { createClient } from "@/lib/supabase/server";
import { getActiveWorkspace } from "@/lib/workspace";

export type AppNotification = {
  id: string;
  environmentId: string | null;
  environmentName: string | null;
  severity: "alta" | "media" | "baixa";
  title: string;
  detail: string;
  createdAt: string;
  read: boolean;
};

export type NotificationsState = { available: boolean; items: AppNotification[]; unread: number };

const LIMIT = 30;

/** Últimas notificações do workspace ativo. Sem a migration 0009, devolve available=false (o sino some). */
export async function listNotifications(): Promise<NotificationsState> {
  const workspace = await getActiveWorkspace();
  if (!workspace) return { available: false, items: [], unread: 0 };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("notifications")
    .select("id, environment_id, severity, title, detail, created_at, read_at")
    .eq("workspace_id", workspace.workspaceId)
    .order("created_at", { ascending: false })
    .limit(LIMIT);
  if (error) return { available: false, items: [], unread: 0 };

  const envIds = [...new Set((data ?? []).map((n) => n.environment_id).filter(Boolean))] as string[];
  const names = new Map<string, string>();
  if (envIds.length > 0) {
    const { data: envs } = await supabase.from("fluig_environments").select("id, name").in("id", envIds);
    for (const e of envs ?? []) names.set(e.id as string, e.name as string);
  }

  const items: AppNotification[] = (data ?? []).map((n) => ({
    id: n.id as string,
    environmentId: (n.environment_id as string | null) ?? null,
    environmentName: n.environment_id ? (names.get(n.environment_id as string) ?? null) : null,
    severity: n.severity as AppNotification["severity"],
    title: n.title as string,
    detail: n.detail as string,
    createdAt: n.created_at as string,
    read: n.read_at !== null,
  }));
  return { available: true, items, unread: items.filter((i) => !i.read).length };
}

/** Marca todas as notificações do workspace como lidas. */
export async function markAllNotificationsRead(): Promise<void> {
  const workspace = await getActiveWorkspace();
  if (!workspace) return;
  const supabase = await createClient();
  await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("workspace_id", workspace.workspaceId)
    .is("read_at", null);
}
