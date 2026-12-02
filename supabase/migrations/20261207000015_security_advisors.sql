-- Correções dos avisos do Supabase (Security e Performance Advisor). Idempotente.
--
-- 1. pg_net fora do schema public.
-- 2. rls_auto_enable() (função criada pelo Supabase) sem EXECUTE para anon/authenticated.
-- 3. Funções SECURITY DEFINER das policies (is_workspace_member, has_workspace_role) num schema
--    "private", que a API (PostgREST) não expõe. Ficam em public apenas "cascas" SECURITY INVOKER
--    com a mesma assinatura: as migrations antigas continuam reaplicáveis e o app continua chamando
--    rpc("has_workspace_role"), mas nenhuma função com privilégio elevado fica exposta na API.
--    As policies existentes passam a usar a função de private sozinhas (Postgres guarda o OID).
-- 4. Índices nas chaves estrangeiras apontadas pelo Performance Advisor.

-- ---------------------------------------------------------------------------------------------
-- 1. pg_net no schema extensions. Os jobs do pg_cron chamam net.http_get (schema "net", criado
--    pela própria extensão), então continuam funcionando. Requisições na fila são descartadas.
-- ---------------------------------------------------------------------------------------------
do $$
begin
  if exists (
    select 1 from pg_extension e join pg_namespace n on n.oid = e.extnamespace
    where e.extname = 'pg_net' and n.nspname = 'public'
  ) then
    drop extension pg_net;
    create extension pg_net with schema extensions;
  elsif not exists (select 1 from pg_extension where extname = 'pg_net') then
    create extension pg_net with schema extensions;
  end if;
end $$;

-- ---------------------------------------------------------------------------------------------
-- 2. rls_auto_enable(): só o sistema (event trigger) precisa executá-la.
-- ---------------------------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'rls_auto_enable') then
    execute 'revoke execute on function public.rls_auto_enable() from public, anon, authenticated';
  end if;
end $$;

-- ---------------------------------------------------------------------------------------------
-- 3. Funções das policies em private + cascas SECURITY INVOKER em public.
-- ---------------------------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

do $$
begin
  -- Move só se a versão em public ainda for a SECURITY DEFINER original (não a casca).
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'is_workspace_member' and p.prosecdef
  ) and not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.proname = 'is_workspace_member'
  ) then
    alter function public.is_workspace_member(uuid) set schema private;
  end if;
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'has_workspace_role' and p.prosecdef
  ) and not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.proname = 'has_workspace_role'
  ) then
    alter function public.has_workspace_role(uuid, text[]) set schema private;
  end if;
end $$;

revoke all on function private.is_workspace_member(uuid) from public, anon;
revoke all on function private.has_workspace_role(uuid, text[]) from public, anon;
grant execute on function private.is_workspace_member(uuid) to authenticated, service_role;
grant execute on function private.has_workspace_role(uuid, text[]) to authenticated, service_role;

create or replace function public.is_workspace_member(ws uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$ select private.is_workspace_member(ws) $$;

create or replace function public.has_workspace_role(ws uuid, allowed_roles text[])
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$ select private.has_workspace_role(ws, allowed_roles) $$;

revoke all on function public.is_workspace_member(uuid) from public, anon;
revoke all on function public.has_workspace_role(uuid, text[]) from public, anon;
grant execute on function public.is_workspace_member(uuid) to authenticated, service_role;
grant execute on function public.has_workspace_role(uuid, text[]) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- 4. Índices de chaves estrangeiras (consultas por workspace e exclusões em cascata).
-- ---------------------------------------------------------------------------------------------
create index if not exists ai_conversations_user_idx            on public.ai_conversations (user_id);
create index if not exists ai_conversations_workspace_idx       on public.ai_conversations (workspace_id);
create index if not exists ai_messages_conversation_ws_idx      on public.ai_messages (conversation_id, workspace_id);
create index if not exists ai_messages_workspace_idx            on public.ai_messages (workspace_id);
create index if not exists collections_created_by_idx           on public.collections (created_by);
create index if not exists collections_workspace_idx            on public.collections (workspace_id);
create index if not exists diagnostics_user_idx                 on public.diagnostics (user_id);
create index if not exists fluig_environments_created_by_idx    on public.fluig_environments (created_by);
create index if not exists kb_chunks_catalog_entry_idx          on public.kb_chunks (catalog_entry_id);
create index if not exists kb_documents_source_idx              on public.kb_documents (source_id);
create index if not exists monitoring_snapshots_env_ws_idx      on public.monitoring_snapshots (environment_id, workspace_id);
create index if not exists monitoring_snapshots_workspace_idx   on public.monitoring_snapshots (workspace_id);
create index if not exists notifications_env_ws_idx             on public.notifications (environment_id, workspace_id);
create index if not exists request_history_env_ws_idx          on public.request_history (environment_id, workspace_id);
create index if not exists request_history_user_idx             on public.request_history (user_id);
create index if not exists saved_requests_collection_ws_idx     on public.saved_requests (collection_id, workspace_id);
create index if not exists saved_requests_created_by_idx        on public.saved_requests (created_by);
create index if not exists saved_requests_env_ws_idx            on public.saved_requests (environment_id, workspace_id);
create index if not exists saved_requests_workspace_idx         on public.saved_requests (workspace_id);
create index if not exists soap_operations_workspace_idx        on public.soap_operations (workspace_id);
create index if not exists soap_operations_wsdl_ws_idx          on public.soap_operations (wsdl_id, workspace_id);
create index if not exists soap_wsdls_created_by_idx            on public.soap_wsdls (created_by);
create index if not exists soap_wsdls_workspace_idx             on public.soap_wsdls (workspace_id);
create index if not exists workspaces_created_by_idx            on public.workspaces (created_by);

-- kb_chunks_embedding_idx fica: é reservado para a busca por embeddings (ainda não usada).
