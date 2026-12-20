import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformRole } from "@/lib/platform";
import { isMissingSchema, type WorkspaceKind } from "./active";
import type { MemberRole } from "./members-view";

export type StaffWorkspace = { id: string; name: string; kind: WorkspaceKind; archived: boolean; members: number; environments: number };
export type StaffUser = {
  id: string;
  name: string | null;
  email: string | null;
  createdAt: string;
  memberships: { workspaceId: string; role: MemberRole }[];
};
export type StaffEnvironment = { id: string; name: string; workspaceId: string };

/** Quantas contas existem (número da aba Pessoas). */
export async function staffPeopleCount(): Promise<number | null> {
  if ((await getPlatformRole()) === null) return null;
  const { count } = await createAdminClient().from("profiles").select("id", { count: "exact", head: true });
  return count ?? null;
}

/** Ambientes de um workspace (só id e nome), para a equipe mover na tela Workspaces. */
export async function staffWorkspaceEnvironments(workspaceId: string): Promise<StaffEnvironment[] | null> {
  if ((await getPlatformRole()) === null) return null;
  const { data } = await createAdminClient().from("fluig_environments").select("id, name, workspace_id").eq("workspace_id", workspaceId).order("name");
  return (data ?? []).map((e) => ({ id: e.id as string, name: e.name as string, workspaceId: e.workspace_id as string }));
}

export type StaffDirectory = {
  /** false sem a migration 0025: transferir membros funciona, mover ambiente e tipo/arquivar não. */
  hasTeams: boolean;
  workspaces: StaffWorkspace[];
  users: StaffUser[];
  environments: StaffEnvironment[];
};

/**
 * Visão da equipe da plataforma: todas as pessoas, workspaces e ambientes. Lido com service role
 * depois de conferir o papel de plataforma; nada de credencial (só id, nome e workspace do ambiente).
 */
export async function staffDirectory(): Promise<StaffDirectory | null> {
  if ((await getPlatformRole()) === null) return null;
  const admin = createAdminClient();
  const [wsFull, { data: members }, { data: profiles }, { data: envs }] = await Promise.all([
    admin.from("workspaces").select("id, name, kind, archived_at").order("name"),
    admin.from("workspace_members").select("workspace_id, user_id, role"),
    admin.from("profiles").select("id, full_name, email, created_at").order("created_at"),
    admin.from("fluig_environments").select("id, name, workspace_id").order("name"),
  ]);
  const hasTeams = !wsFull.error;
  const wsRows = hasTeams
    ? (wsFull.data ?? [])
    : isMissingSchema(wsFull.error)
      ? ((await admin.from("workspaces").select("id, name").order("name")).data ?? [])
      : [];
  const memberRows = members ?? [];
  const envRows = envs ?? [];
  return {
    hasTeams,
    workspaces: (wsRows as { id: string; name: string; kind?: WorkspaceKind; archived_at?: string | null }[]).map((w) => ({
      id: w.id,
      name: w.name,
      kind: w.kind ?? "cliente",
      archived: Boolean(w.archived_at),
      members: memberRows.filter((m) => m.workspace_id === w.id).length,
      environments: envRows.filter((e) => e.workspace_id === w.id).length,
    })),
    users: (profiles ?? []).map((p) => ({
      id: p.id as string,
      name: (p.full_name as string | null) ?? null,
      email: (p.email as string | null) ?? null,
      createdAt: p.created_at as string,
      memberships: memberRows.filter((m) => m.user_id === p.id).map((m) => ({ workspaceId: m.workspace_id as string, role: m.role as MemberRole })),
    })),
    environments: envRows.map((e) => ({ id: e.id as string, name: e.name as string, workspaceId: e.workspace_id as string })),
  };
}
