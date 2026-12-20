import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { WORKSPACE_COOKIE, isMissingSchema, pickActiveWorkspace, type WorkspaceKind } from "@/modules/workspaces/active";

export type MyWorkspace = {
  workspaceId: string;
  name: string;
  kind: WorkspaceKind;
  role: "owner" | "admin" | "member" | "viewer";
  since: string;
  archived: boolean;
};

/**
 * Workspaces de que o usuário participa (RLS), com tipo e arquivamento quando a migration 0025
 * existe. Sem ela, todos contam como "cliente" e nenhum como arquivado.
 */
export const listMyWorkspaces = cache(async (): Promise<{ userId: string; workspaces: MyWorkspace[] } | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: rows } = await supabase
    .from("workspace_members")
    .select("workspace_id, role, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });
  const members = rows ?? [];
  if (members.length === 0) return { userId: user.id, workspaces: [] };

  const ids = members.map((m) => m.workspace_id as string);
  let info = new Map<string, { name: string; kind: WorkspaceKind; archived: boolean }>();
  const full = await supabase.from("workspaces").select("id, name, kind, archived_at").in("id", ids);
  if (!full.error) {
    info = new Map((full.data ?? []).map((w) => [w.id as string, { name: w.name as string, kind: (w.kind as WorkspaceKind) ?? "cliente", archived: Boolean(w.archived_at) }]));
  } else if (isMissingSchema(full.error)) {
    const basic = await supabase.from("workspaces").select("id, name").in("id", ids);
    info = new Map((basic.data ?? []).map((w) => [w.id as string, { name: w.name as string, kind: "cliente" as const, archived: false }]));
  }

  return {
    userId: user.id,
    workspaces: members.map((m) => {
      const w = info.get(m.workspace_id as string);
      return {
        workspaceId: m.workspace_id as string,
        name: w?.name ?? "Workspace",
        kind: w?.kind ?? "cliente",
        role: m.role as MyWorkspace["role"],
        since: m.created_at as string,
        archived: w?.archived ?? false,
      };
    }),
  };
});

/**
 * Workspace ativo do usuário: o escolhido no menu da conta (ou o do ambiente selecionado no
 * cabeçalho), guardado no cookie `fis-ws`, desde que a pessoa participe dele e ele não esteja
 * arquivado. Sem escolha válida, o mais antigo. O acesso continua decidido por RLS.
 */
export const getActiveWorkspace = cache(async () => {
  const mine = await listMyWorkspaces();
  if (!mine) return null;
  const jar = await cookies();
  const picked = pickActiveWorkspace(mine.workspaces, jar.get(WORKSPACE_COOKIE)?.value ?? null);
  if (!picked) return null;
  return { userId: mine.userId, workspaceId: picked.workspaceId, role: picked.role };
});

export const WRITE_ROLES = ["owner", "admin", "member"] as const;
export const ADMIN_ROLES = ["owner", "admin"] as const;
