"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { audit } from "@/lib/security/audit";
import { hitRateLimit, rateLimitMessage } from "@/lib/security/rate-limit";
import { ADMIN_ROLES } from "@/lib/workspace";
import { generateWidgetToken } from "./token";

export type TokenActionState = { ok?: boolean; message?: string; token?: string };

const CreateSchema = z.object({
  environmentId: z.uuid(),
  label: z.string().trim().min(1, { error: "Dê um nome ao token (ex.: Fluig produção)." }).max(80),
});

/** Ambiente do workspace em que o usuário é owner/admin (RLS + função do banco). */
async function adminEnvironment(environmentId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: env } = await supabase.from("fluig_environments").select("id, workspace_id, name").eq("id", environmentId).maybeSingle();
  if (!env) return null;
  const { data: allowed } = await supabase.rpc("has_workspace_role", { ws: env.workspace_id, allowed_roles: [...ADMIN_ROLES] });
  if (!allowed) return null;
  return { userId: user.id, env: env as { id: string; workspace_id: string; name: string } };
}

/**
 * Cria um token do widget do Fluig para o ambiente. O valor aparece só nesta resposta; o banco
 * guarda o hash. Gravação com service role (o navegador não grava nessa tabela).
 */
export async function createWidgetToken(_prev: TokenActionState, formData: FormData): Promise<TokenActionState> {
  const parsed = CreateSchema.safeParse({ environmentId: formData.get("environmentId"), label: formData.get("label") });
  if (!parsed.success) return { message: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const found = await adminEnvironment(parsed.data.environmentId);
  if (!found) return { message: "Só owner ou admin do cliente gera tokens do widget." };
  const rate = await hitRateLimit("environmentWrite", found.userId);
  if (!rate.allowed) return { message: rateLimitMessage(rate.retryAfterSeconds) };

  const { token, hash, prefix } = generateWidgetToken();
  const { error } = await createAdminClient().from("widget_tokens").insert({
    workspace_id: found.env.workspace_id,
    environment_id: found.env.id,
    label: parsed.data.label,
    token_hash: hash,
    token_prefix: prefix,
    created_by: found.userId,
  });
  if (error) {
    return {
      message: /widget_tokens/.test(error.message)
        ? "Aplique a migration 20261210000019_widget_tokens.sql no Supabase antes de gerar tokens."
        : "Não foi possível gerar o token.",
    };
  }
  await audit({
    workspaceId: found.env.workspace_id,
    userId: found.userId,
    environmentId: found.env.id,
    action: "widget_token.create",
    detail: { rotulo: parsed.data.label, prefixo: prefix },
  });
  revalidatePath("/ambientes");
  return { ok: true, token };
}

export async function revokeWidgetToken(tokenId: string): Promise<TokenActionState> {
  const id = z.uuid().safeParse(tokenId);
  if (!id.success) return { message: "Token inválido." };
  const supabase = await createClient();
  const { data: row } = await supabase.from("widget_tokens").select("id, environment_id, label, token_prefix, revoked_at").eq("id", id.data).maybeSingle();
  if (!row) return { message: "Token não encontrado." };
  const found = await adminEnvironment(row.environment_id as string);
  if (!found) return { message: "Só owner ou admin do cliente revoga tokens." };
  if (row.revoked_at) return { ok: true, message: "O token já estava revogado." };

  const { error } = await createAdminClient().from("widget_tokens").update({ revoked_at: new Date().toISOString() }).eq("id", id.data);
  if (error) return { message: "Não foi possível revogar o token." };
  await audit({
    workspaceId: found.env.workspace_id,
    userId: found.userId,
    environmentId: found.env.id,
    action: "widget_token.revoke",
    detail: { rotulo: row.label, prefixo: row.token_prefix },
  });
  revalidatePath("/ambientes");
  return { ok: true, message: "Token revogado: o widget desse Fluig para de funcionar na hora." };
}
