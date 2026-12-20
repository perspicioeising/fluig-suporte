import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformRole } from "@/lib/platform";
import { isMissingSchema, type WorkspaceKind } from "./active";

export type MemberRole = "owner" | "admin" | "member" | "viewer";

export type WorkspaceSummary = {
  id: string;
  name: string;
  createdAt: string;
  /** Time TOTVS, cliente ou pessoal (migration 0025; sem ela, "cliente"). */
  kind: WorkspaceKind;
  /** Arquivado: some das listas de quem não é da equipe da plataforma. */
  archived: boolean;
  /** Papel do usuário neste cliente (null: analista TOTVS sem participação). */
  myRole: MemberRole | null;
  members: number;
  environments: number;
  /** Pode convidar e gerenciar membros (owner/admin do cliente ou admin TOTVS). */
  canManage: boolean;
};

export type MemberRow = {
  userId: string;
  email: string | null;
  name: string | null;
  role: MemberRole;
  since: string;
  /** Nunca entrou no app (convite ainda não aceito): pode receber o convite de novo. */
  pending: boolean;
};

/**
 * Workspaces visíveis: os do usuário (RLS) ou todos, para analista TOTVS. Sem dados de
 * credenciais. A contagem de membros e ambientes respeita o mesmo RLS.
 */
export async function listWorkspaces(): Promise<{ platformRole: Awaited<ReturnType<typeof getPlatformRole>>; workspaces: WorkspaceSummary[] }> {
  const supabase = await createClient();
  const [{ data: auth }, platformRole] = await Promise.all([supabase.auth.getUser(), getPlatformRole()]);
  const uid = auth.user?.id;
  const [wsResult, { data: members }, { data: envs }] = await Promise.all([
    supabase.from("workspaces").select("id, name, created_at, kind, archived_at").order("name"),
    supabase.from("workspace_members").select("workspace_id, user_id, role"),
    supabase.from("fluig_environments").select("workspace_id"),
  ]);
  // Sem a migration 0025 (colunas kind/archived_at), lê só o básico.
  const ws = !wsResult.error
    ? wsResult.data
    : isMissingSchema(wsResult.error)
      ? (await supabase.from("workspaces").select("id, name, created_at").order("name")).data
      : [];
  const count = (rows: { workspace_id: string }[] | null, id: string) => (rows ?? []).filter((r) => r.workspace_id === id).length;
  return {
    platformRole,
    workspaces: ((ws ?? []) as { id: string; name: string; created_at: string; kind?: WorkspaceKind; archived_at?: string | null }[])
      .filter((w) => platformRole !== null || !w.archived_at)
      .map((w) => {
      const mine = (members ?? []).find((m) => m.workspace_id === w.id && m.user_id === uid);
      const myRole = (mine?.role as MemberRole | undefined) ?? null;
      return {
        id: w.id as string,
        name: w.name as string,
        createdAt: w.created_at as string,
        kind: w.kind ?? "cliente",
        archived: Boolean(w.archived_at),
        myRole,
        members: count(members as { workspace_id: string }[] | null, w.id as string),
        environments: count(envs as { workspace_id: string }[] | null, w.id as string),
        canManage: platformRole === "admin" || myRole === "owner" || myRole === "admin",
      };
    }),
  };
}

/**
 * Membros de um workspace com e-mail (perfil lido no servidor depois da checagem de acesso pelo
 * RLS) e se já entraram alguma vez no app (Auth, service role; só o horário do último acesso).
 */
export async function listMembers(workspaceId: string): Promise<MemberRow[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("workspace_members").select("user_id, role, created_at").eq("workspace_id", workspaceId).order("created_at");
  const rows = data ?? [];
  if (rows.length === 0) return [];
  const admin = createAdminClient();
  const ids = rows.map((r) => r.user_id as string);
  // Último acesso de cada membro (poucos por workspace; falha vira "não pendente" para não exibir aviso errado).
  const signedIn = new Map(
    await Promise.all(
      ids.map(async (id) => {
        const { data: u, error } = await admin.auth.admin.getUserById(id);
        return [id, error || !u.user ? true : Boolean(u.user.last_sign_in_at)] as const;
      }),
    ),
  );
  const { data: profiles } = await admin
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
    pending: signedIn.get(r.user_id as string) === false,
  }));
}
