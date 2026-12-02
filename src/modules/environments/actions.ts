"use server";

import * as z from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptJson, encryptJson } from "@/lib/security/crypto";
import { ADMIN_ROLES, getActiveWorkspace } from "@/lib/workspace";
import type { AuthType, EnvFormState } from "./constants";
import { CredentialsSchemas, EnvironmentSchema, normalizeBaseUrl } from "./schemas";

const NO_PERMISSION: EnvFormState = {
  message: "Você não tem permissão para gerenciar ambientes neste workspace.",
};

function fieldErrors(error: z.ZodError) {
  return z.flattenError(error).fieldErrors as Record<string, string[] | undefined>;
}

function formObject(formData: FormData) {
  const out: Record<string, FormDataEntryValue> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value === "string") out[key] = value;
  }
  return out;
}

export async function createEnvironment(
  _state: EnvFormState,
  formData: FormData,
): Promise<EnvFormState> {
  const workspace = await getActiveWorkspace();
  if (!workspace || !(ADMIN_ROLES as readonly string[]).includes(workspace.role)) {
    return NO_PERMISSION;
  }

  const parsed = EnvironmentSchema.safeParse(formObject(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };

  let baseUrl: string;
  try {
    baseUrl = normalizeBaseUrl(parsed.data.base_url, parsed.data.auth_type);
  } catch (error) {
    return { errors: { base_url: [(error as Error).message] } };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("fluig_environments").insert({
    workspace_id: workspace.workspaceId,
    name: parsed.data.name,
    base_url: baseUrl,
    auth_type: parsed.data.auth_type,
    is_active: parsed.data.is_active,
    allow_write_methods: parsed.data.allow_write_methods,
    created_by: workspace.userId,
  });

  if (error) {
    return {
      message:
        error.code === "23505"
          ? "Já existe um ambiente com esse nome."
          : "Não foi possível criar o ambiente.",
    };
  }

  revalidatePath("/ambientes");
  return { ok: true, message: "Ambiente criado. Agora cadastre as credenciais, se houver." };
}

export async function updateEnvironment(
  _state: EnvFormState,
  formData: FormData,
): Promise<EnvFormState> {
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { message: "Ambiente inválido." };

  const parsed = EnvironmentSchema.safeParse(formObject(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };

  let baseUrl: string;
  try {
    baseUrl = normalizeBaseUrl(parsed.data.base_url, parsed.data.auth_type);
  } catch (error) {
    return { errors: { base_url: [(error as Error).message] } };
  }

  const supabase = await createClient();
  const { data: current } = await supabase
    .from("fluig_environments")
    .select("id, workspace_id, auth_type")
    .eq("id", id.data)
    .maybeSingle();
  if (!current) return { message: "Ambiente não encontrado." };

  const { data: allowed } = await supabase.rpc("has_workspace_role", {
    ws: current.workspace_id,
    allowed_roles: [...ADMIN_ROLES],
  });
  if (!allowed) return NO_PERMISSION;

  const { error } = await supabase
    .from("fluig_environments")
    .update({
      name: parsed.data.name,
      base_url: baseUrl,
      auth_type: parsed.data.auth_type,
      is_active: parsed.data.is_active,
      allow_write_methods: parsed.data.allow_write_methods,
    })
    .eq("id", id.data);

  if (error) {
    return {
      message:
        error.code === "23505"
          ? "Já existe um ambiente com esse nome."
          : "Não foi possível salvar o ambiente.",
    };
  }

  // Trocar o tipo de autenticação invalida as credenciais antigas.
  if (current.auth_type !== parsed.data.auth_type) {
    await createAdminClient()
      .from("fluig_environments")
      .update({ encrypted_credentials: null })
      .eq("id", id.data)
      .eq("workspace_id", current.workspace_id);
  }

  revalidatePath("/ambientes");
  return { ok: true, message: "Ambiente atualizado." };
}

export async function saveCredentials(
  _state: EnvFormState,
  formData: FormData,
): Promise<EnvFormState> {
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { message: "Ambiente inválido." };

  const supabase = await createClient();
  const { data: env } = await supabase
    .from("fluig_environments")
    .select("id, workspace_id, auth_type")
    .eq("id", id.data)
    .maybeSingle();
  if (!env) return { message: "Ambiente não encontrado." };

  const { data: allowed } = await supabase.rpc("has_workspace_role", {
    ws: env.workspace_id,
    allowed_roles: [...ADMIN_ROLES],
  });
  if (!allowed) return NO_PERMISSION;

  const authType = env.auth_type as AuthType;
  if (authType === "none") {
    return { message: "Este ambiente não usa autenticação." };
  }

  const parsed = CredentialsSchemas[authType].safeParse(formObject(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };

  // Gravação com service role: a coluna não é gravável pelo navegador.
  const { error } = await createAdminClient()
    .from("fluig_environments")
    .update({ encrypted_credentials: encryptJson(parsed.data) })
    .eq("id", env.id)
    .eq("workspace_id", env.workspace_id);
  if (error) return { message: "Não foi possível salvar as credenciais." };

  revalidatePath("/ambientes");
  return { ok: true, message: "Credenciais salvas com segurança (cifradas)." };
}

export async function clearCredentials(formData: FormData): Promise<void> {
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return;

  const supabase = await createClient();
  const { data: env } = await supabase
    .from("fluig_environments")
    .select("id, workspace_id")
    .eq("id", id.data)
    .maybeSingle();
  if (!env) return;

  const { data: allowed } = await supabase.rpc("has_workspace_role", {
    ws: env.workspace_id,
    allowed_roles: [...ADMIN_ROLES],
  });
  if (!allowed) return;

  await createAdminClient()
    .from("fluig_environments")
    .update({ encrypted_credentials: null })
    .eq("id", env.id)
    .eq("workspace_id", env.workspace_id);
  revalidatePath("/ambientes");
}

export async function deleteEnvironment(formData: FormData): Promise<void> {
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return;

  // O RLS só permite a owner/admin do workspace.
  const supabase = await createClient();
  await supabase.from("fluig_environments").delete().eq("id", id.data);
  revalidatePath("/ambientes");
}

/* ------------------------- credenciais do portal (migration 0014) ------------------------- */

const MISSING_PORTAL = "Para guardar o acesso ao portal, aplique a migration 20261206000014_portal_credentials.sql no Supabase.";

/** Ambiente visível ao usuário (RLS) e o usuário é owner/admin do workspace dele. */
async function manageableEnvironment(id: string) {
  const supabase = await createClient();
  const { data: env } = await supabase.from("fluig_environments").select("id, workspace_id, auth_type, base_url").eq("id", id).maybeSingle();
  if (!env) return null;
  const { data: allowed } = await supabase.rpc("has_workspace_role", { ws: env.workspace_id, allowed_roles: [...ADMIN_ROLES] });
  return allowed ? env : null;
}

/** Usuário, senha e empresa do portal num ambiente que não é Basic (ex.: OAuth 1.0a da API REST). */
export async function savePortalCredentials(_state: EnvFormState, formData: FormData): Promise<EnvFormState> {
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { message: "Ambiente inválido." };
  const env = await manageableEnvironment(id.data);
  if (!env) return NO_PERMISSION;
  if (env.auth_type === "basic") return { message: "Ambientes Basic já usam as próprias credenciais no portal." };

  const parsed = CredentialsSchemas.basic.safeParse(formObject(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };

  const { error } = await createAdminClient()
    .from("fluig_environments")
    .update({ encrypted_portal_credentials: encryptJson(parsed.data) })
    .eq("id", env.id)
    .eq("workspace_id", env.workspace_id);
  if (error) return { message: /column/i.test(error.message) ? MISSING_PORTAL : "Não foi possível salvar o acesso ao portal." };

  revalidatePath("/", "layout");
  return { ok: true, message: "Acesso ao portal salvo (cifrado). Monitoramento, DevTools e SOAP já podem usar este ambiente." };
}

export async function clearPortalCredentials(formData: FormData): Promise<void> {
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return;
  const env = await manageableEnvironment(id.data);
  if (!env) return;
  await createAdminClient()
    .from("fluig_environments")
    .update({ encrypted_portal_credentials: null })
    .eq("id", env.id)
    .eq("workspace_id", env.workspace_id);
  revalidatePath("/", "layout");
}

/**
 * Junta dois cadastros do mesmo servidor: copia o usuário e a senha de um ambiente Basic para o
 * acesso ao portal deste ambiente. A cópia é feita no servidor (a senha nunca passa pelo navegador).
 * Opcionalmente desativa o ambiente Basic de origem (não exclui: o histórico dele continua lá).
 */
export async function copyPortalCredentials(_state: EnvFormState, formData: FormData): Promise<EnvFormState> {
  const parsed = z
    .object({ id: z.uuid(), sourceId: z.uuid(), deactivate: z.literal("on").optional() })
    .safeParse({ id: formData.get("id"), sourceId: formData.get("sourceId"), deactivate: formData.get("deactivate") ?? undefined });
  if (!parsed.success) return { message: "Escolha o ambiente de origem." };
  const [target, source] = await Promise.all([manageableEnvironment(parsed.data.id), manageableEnvironment(parsed.data.sourceId)]);
  if (!target || !source) return NO_PERMISSION;
  if (target.workspace_id !== source.workspace_id) return { message: "Os ambientes precisam ser do mesmo workspace." };
  if (source.auth_type !== "basic") return { message: "A origem precisa ser um ambiente Basic (usuário e senha)." };
  if (new URL(source.base_url).host !== new URL(target.base_url).host) return { message: "Os dois ambientes precisam apontar para o mesmo servidor." };

  const admin = createAdminClient();
  const { data: src } = await admin
    .from("fluig_environments")
    .select("encrypted_credentials")
    .eq("id", source.id)
    .eq("workspace_id", source.workspace_id)
    .maybeSingle();
  if (!src?.encrypted_credentials) return { message: "O ambiente de origem não tem credenciais cadastradas." };

  // Recifra só os campos esperados (usuário, senha, empresa).
  let creds: { username?: string; password?: string; tenant?: string };
  try {
    creds = decryptJson(src.encrypted_credentials);
  } catch {
    return { message: "Não foi possível ler as credenciais da origem." };
  }
  const clean = CredentialsSchemas.basic.safeParse(creds);
  if (!clean.success) return { message: "As credenciais da origem não são de usuário e senha." };

  const { error } = await admin
    .from("fluig_environments")
    .update({ encrypted_portal_credentials: encryptJson(clean.data) })
    .eq("id", target.id)
    .eq("workspace_id", target.workspace_id);
  if (error) return { message: /column/i.test(error.message) ? MISSING_PORTAL : "Não foi possível copiar o acesso ao portal." };

  if (parsed.data.deactivate) {
    await admin.from("fluig_environments").update({ is_active: false }).eq("id", source.id).eq("workspace_id", source.workspace_id);
  }
  revalidatePath("/", "layout");
  return {
    ok: true,
    message: parsed.data.deactivate
      ? "Acesso ao portal copiado e o ambiente Basic de origem foi desativado."
      : "Acesso ao portal copiado. O ambiente Basic de origem continua ativo.",
  };
}
