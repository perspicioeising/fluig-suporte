import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { isMissingSchema } from "./active";
import { hashInviteToken, inviteState, isInviteTokenShape, type InviteState } from "./invite-token";

/**
 * Leitura dos links de convite (migration 0025). A tabela não tem policies: só o servidor lê, com
 * service role, depois de conferir a permissão (quem chama `listInvites` já checou owner/admin).
 */

export type InviteRow = {
  id: string;
  workspace_id: string;
  role: "admin" | "member" | "viewer";
  allowed_domain: string | null;
  expires_at: string;
  max_uses: number | null;
  uses: number;
  revoked_at: string | null;
  token_prefix: string;
};

const COLUMNS = "id, workspace_id, role, allowed_domain, expires_at, max_uses, uses, revoked_at, token_prefix";

/** Convite pelo token do link (o token nunca é gravado, só o hash). */
export async function findInvite(token: string): Promise<{ invite: InviteRow; workspaceName: string } | null> {
  if (!isInviteTokenShape(token)) return null;
  const admin = createAdminClient();
  const { data, error } = await admin.from("workspace_invites").select(COLUMNS).eq("token_hash", hashInviteToken(token)).maybeSingle();
  if (error || !data) return null;
  const { data: ws } = await admin.from("workspaces").select("name").eq("id", data.workspace_id).maybeSingle();
  return { invite: data as InviteRow, workspaceName: (ws?.name as string | undefined) ?? "Workspace" };
}

export type InviteListItem = {
  id: string;
  prefix: string;
  role: InviteRow["role"];
  domain: string | null;
  expiresAt: string;
  maxUses: number | null;
  uses: number;
  state: InviteState;
};

/** Links do workspace (os 20 mais recentes). Null sem a migration 0025. */
export async function listInvites(workspaceId: string): Promise<InviteListItem[] | null> {
  const { data, error } = await createAdminClient()
    .from("workspace_invites")
    .select(COLUMNS)
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) return isMissingSchema(error) ? null : [];
  return (data as InviteRow[]).map((r) => ({
    id: r.id,
    prefix: r.token_prefix,
    role: r.role,
    domain: r.allowed_domain,
    expiresAt: r.expires_at,
    maxUses: r.max_uses,
    uses: r.uses,
    state: inviteState(r),
  }));
}
