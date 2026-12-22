"use server";

import * as z from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptJson, encryptJson } from "@/lib/security/crypto";
import { ADMIN_ROLES, getActiveWorkspace } from "@/lib/workspace";
import { audit } from "@/lib/security/audit";
import { hitRateLimit, rateLimitMessage } from "@/lib/security/rate-limit";
import type { AuthType, EnvFormState } from "./constants";
import { CredentialsSchemas, EnvironmentSchema, normalizeBaseUrl } from "./schemas";

const NO_PERMISSION: EnvFormState = {
  message: "Você não tem permissão para gerenciar ambientes neste workspace.",
};

async function actorId(): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return data.user?.id ?? null;
}

/** Limite de gravações por usuário (credenciais e cadastro). Null quando pode seguir. */
async function writeLimited(userId: string | null): Promise<EnvFormState | null> {
  if (!userId) return null;
  const r = await hitRateLimit("environmentWrite", userId);
  return r.allowed ? null : { message: rateLimitMessage(r.retryAfterSeconds) };
}

function fieldErrors(error: z.ZodError) {
  return z.flattenError(error).fieldErrors as Record<string, string[] | undefined>;
}

/** Coluna ausente (migration não aplicada): Postgres 42703 / PostgREST PGRST204. */
function isMissingColumn(error: { code?: string; message?: string }): boolean {
  return error.code === "42703" || error.code === "PGRST204" || /column/i.test(error.message ?? "");
}

/**
 * Erro de validação do cadastro/edição. Nome e URL mostram o erro no próprio campo; para os demais
 * campos (autenticação, caixas, intervalo) a mensagem geral evita o "não aconteceu nada".
 */
function invalidEnvironment(error: z.ZodError): EnvFormState {
  const errors = fieldErrors(error);
  const hidden = error.issues.find((i) => !["name", "base_url"].includes(String(i.path[0])));
  return hidden ? { errors, message: `Não foi possível salvar: confira o campo "${String(hidden.path[0] ?? "formulário")}".` } : { errors };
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
  const active = await getActiveWorkspace();
  if (!active) return NO_PERMISSION;
  // Cliente escolhido no formulário (quem administra mais de um); senão, o workspace padrão.
  const chosen = z.uuid().safeParse(formData.get("workspace_id"));
  let workspace = active;
  if (chosen.success && chosen.data !== active.workspaceId) {
    const supabase = await createClient();
    const { data: ok } = await supabase.rpc("has_workspace_role", { ws: chosen.data, allowed_roles: [...ADMIN_ROLES] });
    if (!ok) return NO_PERMISSION;
    workspace = { ...active, workspaceId: chosen.data, role: "admin" };
  } else if (!(ADMIN_ROLES as readonly string[]).includes(active.role)) {
    return NO_PERMISSION;
  }
  const limitedCreate = await writeLimited(workspace.userId);
  if (limitedCreate) return limitedCreate;

  const parsed = EnvironmentSchema.safeParse(formObject(formData));
  if (!parsed.success) return invalidEnvironment(parsed.error);

  let baseUrl: string;
  try {
    baseUrl = normalizeBaseUrl(parsed.data.base_url, parsed.data.auth_type);
  } catch (error) {
    return { errors: { base_url: [(error as Error).message] } };
  }

  const supabase = await createClient();
  const row = {
    workspace_id: workspace.workspaceId,
    name: parsed.data.name,
    base_url: baseUrl,
    auth_type: parsed.data.auth_type,
    is_active: parsed.data.is_active,
    allow_write_methods: parsed.data.allow_write_methods,
    created_by: workspace.userId,
  };
  // O navegador (authenticated) só tem permissão de INSERT nas colunas da migration 0004; o
  // intervalo da coleta (0013) tem permissão só de UPDATE. Por isso cria sem o intervalo e grava o
  // intervalo logo em seguida (antes, mandar o intervalo no insert recusava todo cadastro).
  const { data: created, error } = await supabase.from("fluig_environments").insert(row).select("id").single();

  if (error || !created) {
    console.error("[ambientes] cadastro recusado", { code: error?.code, message: error?.message });
    return {
      message:
        error?.code === "23505"
          ? "Já existe um ambiente com esse nome neste workspace."
          : error?.code === "42501"
            ? "Você não tem permissão para cadastrar ambientes neste workspace."
            : "Não foi possível criar o ambiente.",
    };
  }
  // Tipo (0029) e intervalo (0013) vão juntos; sem a coluna do tipo, grava só o intervalo.
  let { error: intervalError } = await supabase
    .from("fluig_environments")
    .update({ monitoring_interval_minutes: parsed.data.monitoring_interval_minutes, environment_kind: parsed.data.environment_kind })
    .eq("id", created.id as string);
  if (intervalError && isMissingColumn(intervalError)) {
    ({ error: intervalError } = await supabase
      .from("fluig_environments")
      .update({ monitoring_interval_minutes: parsed.data.monitoring_interval_minutes })
      .eq("id", created.id as string));
  }
  // Sem a migration 0013 (coluna do intervalo) fica o padrão; outro erro não desfaz o cadastro.
  if (intervalError && !isMissingColumn(intervalError)) {
    console.error("[ambientes] intervalo não gravado", { code: intervalError.code, message: intervalError.message });
  }
  // 3 e 5 min sem a migration 0028 (check 23514): o ambiente fica com o padrão e a tela avisa.
  const intervalNote = intervalError?.code === "23514" ? " Os intervalos de 3 e 5 minutos exigem a migration 0028; ficou o padrão de 15 minutos." : "";

  await audit({
    workspaceId: workspace.workspaceId,
    userId: workspace.userId,
    action: "environment.create",
    detail: { name: parsed.data.name, base_url: baseUrl, auth_type: parsed.data.auth_type, monitoring_interval_minutes: parsed.data.monitoring_interval_minutes },
  });
  revalidatePath("/ambientes");
  return { ok: true, message: `Ambiente criado. Agora cadastre as credenciais, se houver.${intervalNote}` };
}

export async function updateEnvironment(
  _state: EnvFormState,
  formData: FormData,
): Promise<EnvFormState> {
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { message: "Ambiente inválido." };

  const parsed = EnvironmentSchema.safeParse(formObject(formData));
  if (!parsed.success) return invalidEnvironment(parsed.error);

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
  const uid = await actorId();
  const limitedUpdate = await writeLimited(uid);
  if (limitedUpdate) return limitedUpdate;

  const changes = {
    name: parsed.data.name,
    base_url: baseUrl,
    auth_type: parsed.data.auth_type,
    is_active: parsed.data.is_active,
    allow_write_methods: parsed.data.allow_write_methods,
  };
  let { error } = await supabase
    .from("fluig_environments")
    .update({ ...changes, monitoring_interval_minutes: parsed.data.monitoring_interval_minutes, environment_kind: parsed.data.environment_kind })
    .eq("id", id.data);
  // Sem a migration 0029 (tipo) ou 0013 (intervalo): grava o que a tabela tem.
  if (error && isMissingColumn(error)) {
    ({ error } = await supabase
      .from("fluig_environments")
      .update({ ...changes, monitoring_interval_minutes: parsed.data.monitoring_interval_minutes })
      .eq("id", id.data));
  }
  if (error && isMissingColumn(error)) ({ error } = await supabase.from("fluig_environments").update(changes).eq("id", id.data));
  // 3 e 5 min sem a migration 0028 (check 23514): salva o resto e avisa.
  let intervalWarning = "";
  if (error?.code === "23514") {
    ({ error } = await supabase.from("fluig_environments").update(changes).eq("id", id.data));
    intervalWarning = " Os intervalos de 3 e 5 minutos exigem a migration 0028; o intervalo anterior foi mantido.";
  }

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

  await audit({
    workspaceId: current.workspace_id,
    userId: uid,
    environmentId: id.data,
    action: "environment.update",
    detail: {
      name: parsed.data.name,
      base_url: baseUrl,
      auth_type: parsed.data.auth_type,
      is_active: parsed.data.is_active,
      allow_write_methods: parsed.data.allow_write_methods,
      monitoring_interval_minutes: parsed.data.monitoring_interval_minutes,
      credentials_removed: current.auth_type !== parsed.data.auth_type,
    },
  });
  revalidatePath("/ambientes");
  return { ok: true, message: `Ambiente atualizado.${intervalWarning}` };
}

/**
 * Ativa ou desativa um ambiente direto da lista (sem abrir a edição). Inativo não executa
 * chamadas, sai do seletor como opção de trabalho e da coleta agendada. Só owner/admin.
 */
export async function setEnvironmentActive(environmentId: string, active: boolean): Promise<EnvFormState> {
  const id = z.uuid().safeParse(environmentId);
  if (!id.success || typeof active !== "boolean") return { message: "Ambiente inválido." };

  const supabase = await createClient();
  const { data: current } = await supabase
    .from("fluig_environments")
    .select("id, workspace_id, name, is_active")
    .eq("id", id.data)
    .maybeSingle();
  if (!current) return { message: "Ambiente não encontrado." };

  const { data: allowed } = await supabase.rpc("has_workspace_role", {
    ws: current.workspace_id,
    allowed_roles: [...ADMIN_ROLES],
  });
  if (!allowed) return NO_PERMISSION;
  const uid = await actorId();
  const limited = await writeLimited(uid);
  if (limited) return limited;
  if (current.is_active === active) return { ok: true, message: active ? "Ambiente já está ativo." : "Ambiente já está inativo." };

  const { error } = await supabase.from("fluig_environments").update({ is_active: active }).eq("id", id.data);
  if (error) return { message: "Não foi possível alterar a situação do ambiente." };

  await audit({
    workspaceId: current.workspace_id,
    userId: uid,
    environmentId: id.data,
    action: "environment.update",
    detail: { name: current.name, is_active: active },
  });
  revalidatePath("/ambientes");
  return { ok: true, message: active ? `"${current.name}" ativado.` : `"${current.name}" desativado.` };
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

  const uid = await actorId();
  const limitedSave = await writeLimited(uid);
  if (limitedSave) return limitedSave;

  const parsed = CredentialsSchemas[authType].safeParse(formObject(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };

  // Gravação com service role: a coluna não é gravável pelo navegador.
  const { error } = await createAdminClient()
    .from("fluig_environments")
    .update({ encrypted_credentials: encryptJson(parsed.data) })
    .eq("id", env.id)
    .eq("workspace_id", env.workspace_id);
  if (error) return { message: "Não foi possível salvar as credenciais." };

  await audit({ workspaceId: env.workspace_id, userId: uid, environmentId: env.id, action: "credentials.save", detail: { auth_type: authType } });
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
  await audit({ workspaceId: env.workspace_id, userId: await actorId(), environmentId: env.id, action: "credentials.clear" });
  revalidatePath("/ambientes");
}

export async function deleteEnvironment(formData: FormData): Promise<void> {
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return;

  // O RLS só permite a owner/admin do workspace.
  const supabase = await createClient();
  const { data: env } = await supabase.from("fluig_environments").select("id, workspace_id, name").eq("id", id.data).maybeSingle();
  if (!env) return;
  const { data: deleted } = await supabase.from("fluig_environments").delete().eq("id", id.data).select("id");
  if (deleted && deleted.length > 0) {
    await audit({ workspaceId: env.workspace_id, userId: await actorId(), environmentId: env.id, action: "environment.delete", detail: { name: env.name } });
  }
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
  const uid = await actorId();
  const limitedPortal = await writeLimited(uid);
  if (limitedPortal) return limitedPortal;

  const parsed = CredentialsSchemas.basic.safeParse(formObject(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };

  const { error } = await createAdminClient()
    .from("fluig_environments")
    .update({ encrypted_portal_credentials: encryptJson(parsed.data) })
    .eq("id", env.id)
    .eq("workspace_id", env.workspace_id);
  if (error) return { message: /column/i.test(error.message) ? MISSING_PORTAL : "Não foi possível salvar o acesso ao portal." };

  await audit({ workspaceId: env.workspace_id, userId: uid, environmentId: env.id, action: "portal_credentials.save", detail: { tenant: parsed.data.tenant ?? null } });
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
  await audit({ workspaceId: env.workspace_id, userId: await actorId(), environmentId: env.id, action: "portal_credentials.clear" });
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
  const uid = await actorId();
  const limitedCopy = await writeLimited(uid);
  if (limitedCopy) return limitedCopy;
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
  await audit({
    workspaceId: target.workspace_id,
    userId: uid,
    environmentId: target.id,
    action: "portal_credentials.copy",
    detail: { source_environment_id: source.id, source_deactivated: !!parsed.data.deactivate },
  });
  revalidatePath("/", "layout");
  return {
    ok: true,
    message: parsed.data.deactivate
      ? "Acesso ao portal copiado e o ambiente Basic de origem foi desativado."
      : "Acesso ao portal copiado. O ambiente Basic de origem continua ativo.",
  };
}
