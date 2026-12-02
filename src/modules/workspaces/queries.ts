import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformRole } from "@/lib/platform";

export type MemberRole = "owner" | "admin" | "member" | "viewer";

export type WorkspaceSummary = {
  id: string;
  name: string;
  createdAt: string;
  /** Papel do usuário neste cliente (null: analista TOTVS sem participação). */
  myRole: MemberRole | null;
  members: number;
  environments: number;
  /** Pode convidar e gerenciar membros (owner/admin do cliente ou admin TOTVS). */
  canManage: boolean;
};

export type MemberRow = { userId: string; email: string | null; name: string | null; role: MemberRole; since: string };

/**
 * Clientes (workspaces) visíveis: os do usuário (RLS) ou todos, para analista TOTVS. Sem dados de
 * credenciais. A contagem de membros e ambientes respeita o mesmo RLS.
 */
export async function listWorkspaces(): Promise<{ platformRole: Awaited<ReturnType<typeof getPlatformRole>>; workspaces: WorkspaceSummary[] }> {
  const supabase = await createClient();
  const [{ data: auth }, platformRole] = await Promise.all([supabase.auth.getUser(), getPlatformRole()]);
  const uid = auth.user?.id;
  const [{ data: ws }, { data: members }, { data: envs }] = await Promise.all([
    supabase.from("workspaces").select("id, name, created_at").order("name"),
    supabase.from("workspace_members").select("workspace_id, user_id, role"),
    supabase.from("fluig_environments").select("workspace_id"),
  ]);
  const count = (rows: { workspace_id: string }[] | null, id: string) => (rows ?? []).filter((r) => r.workspace_id === id).length;
  return {
    platformRole,
    workspaces: (ws ?? []).map((w) => {
      const mine = (members ?? []).find((m) => m.workspace_id === w.id && m.user_id === uid);
      const myRole = (mine?.role as MemberRole | undefined) ?? null;
      return {
        id: w.id as string,
        name: w.name as string,
        createdAt: w.created_at as string,
        myRole,
        members: count(members as { workspace_id: string }[] | null, w.id as string),
        environments: count(envs as { workspace_id: string }[] | null, w.id as string),
        canManage: platformRole === "admin" || myRole === "owner" || myRole === "admin",
      };
    }),
  };
}

/** Membros de um cliente com e-mail (perfil lido no servidor depois da checagem de acesso pelo RLS). */
export async function listMembers(workspaceId: string): Promise<MemberRow[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("workspace_members").select("user_id, role, created_at").eq("workspace_id", workspaceId).order("created_at");
  const rows = data ?? [];
  if (rows.length === 0) return [];
  const { data: profiles } = await createAdminClient()
    .from("profiles")
    .select("id, email, full_name")
    .in("id", rows.map((r) => r.user_id as string));
  const byId = new Map((profiles ?? []).map((p) => [p.id as string, p]));
  return rows.map((r) => ({
    userId: r.user_id as string,
    email: (byId.get(r.user_id as string)?.email as string | null) ?? null,
    name: (byId.get(r.user_id as string)?.full_name as string | null) ?? null,
    role: r.role as MemberRole,
    since: r.created_at as string,
  }));
}
