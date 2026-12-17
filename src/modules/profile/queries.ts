import "server-only";
import { createClient } from "@/lib/supabase/server";
import { getActiveWorkspace } from "@/lib/workspace";
import type { WorkspaceRole } from "./display";

export type Profile = {
  email: string;
  /** Nome cadastrado (null se nunca foi informado). */
  fullName: string | null;
  createdAt: string | null;
  lastSignInAt: string | null;
  role: WorkspaceRole | null;
  workspaceName: string | null;
};

/** Dados do Perfil de quem está logado (RLS: cada um lê só o próprio perfil e o próprio workspace). */
export async function getProfile(): Promise<Profile | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [{ data: profile }, workspace] = await Promise.all([
    supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
    getActiveWorkspace(),
  ]);
  const { data: ws } = workspace
    ? await supabase.from("workspaces").select("name").eq("id", workspace.workspaceId).maybeSingle()
    : { data: null };

  const metaName = typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name : null;
  return {
    email: user.email ?? "",
    fullName: (profile?.full_name as string | null | undefined) ?? metaName,
    createdAt: user.created_at ?? null,
    lastSignInAt: user.last_sign_in_at ?? null,
    role: workspace?.role ?? null,
    workspaceName: (ws?.name as string | undefined) ?? null,
  };
}
