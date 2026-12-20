-- Transferir uma pessoa de workspace levando os dados dela. Idempotente. Depende da 0025.
--
-- O que muda:
--   * As FKs compostas (id, workspace_id) entre as tabelas do workspace passam a ter ON UPDATE
--     CASCADE: ao trocar o workspace de uma conversa, coleção, WSDL ou ambiente, os registros
--     filhos (mensagens, requisições salvas, operações, histórico) acompanham. Leitura e escrita
--     por RLS continuam iguais; nenhuma linha é apagada.
--   * public.transfer_member(): o staff move a pessoa de um workspace para outro numa transação só,
--     levando as conversas do assistente, o histórico REST/SOAP, os diagnósticos, as avaliações,
--     as coleções e os WSDLs que ela criou e, se pedido, os ambientes que ela criou (com coletas,
--     avisos, tokens do widget e o histórico dela nesses ambientes).
--     Regras para não perder vínculos:
--       - histórico e requisições salvas de OUTRAS pessoas num ambiente que sai ficam na origem,
--         sem o vínculo com o ambiente (como em move_environment);
--       - histórico e requisições da pessoa ligados a um ambiente que FICA na origem vão para o
--         destino sem o vínculo com o ambiente (o registro em si não se perde);
--       - a trilha de auditoria fica onde aconteceu.

-- ---------------------------------------------------------------------------------------------
-- FKs compostas com ON UPDATE CASCADE
-- ---------------------------------------------------------------------------------------------
do $$
declare
  r record;
  c text;
begin
  for r in
    select * from (values
      ('saved_requests',  'collection_id',   'collections',        'on delete cascade',                     'saved_requests_collection_ws_fkey'),
      ('saved_requests',  'environment_id',  'fluig_environments', 'on delete set null (environment_id)',   'saved_requests_env_ws_fkey'),
      ('request_history', 'environment_id',  'fluig_environments', 'on delete set null (environment_id)',   'request_history_env_ws_fkey'),
      ('soap_operations', 'wsdl_id',         'soap_wsdls',         'on delete cascade',                     'soap_operations_wsdl_ws_fkey'),
      ('ai_messages',     'conversation_id', 'ai_conversations',   'on delete cascade',                     'ai_messages_conversation_ws_fkey')
    ) as t(child, col, parent, on_delete, fk_name)
  loop
    -- Remove a FK composta atual (qualquer nome) do filho para o pai nas colunas (col, workspace_id).
    for c in
      select con.conname
      from pg_constraint con
      where con.conrelid = format('public.%I', r.child)::regclass
        and con.contype = 'f'
        and con.confrelid = format('public.%I', r.parent)::regclass
        and array_length(con.conkey, 1) = 2
        and (select array_agg(a.attname::text order by a.attname)
             from pg_attribute a
             where a.attrelid = con.conrelid and a.attnum = any (con.conkey)) = (select array_agg(x order by x) from unnest(array[r.col, 'workspace_id']) x)
    loop
      execute format('alter table public.%I drop constraint %I', r.child, c);
    end loop;
    execute format(
      'alter table public.%I add constraint %I foreign key (%I, workspace_id) references public.%I (id, workspace_id) %s on update cascade',
      r.child, r.fk_name, r.col, r.parent, r.on_delete
    );
  end loop;
end $$;

-- ---------------------------------------------------------------------------------------------
-- Transferência da pessoa com os dados
-- ---------------------------------------------------------------------------------------------
create or replace function public.transfer_member(
  p_user uuid,
  p_from uuid,
  p_to uuid,
  p_role text,
  p_with_environments boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from_role text;
  v_envs uuid[];
  v_cols uuid[];
  v_count jsonb := '{}'::jsonb;
  n integer;
  v_hist integer;
begin
  if p_from = p_to then
    raise exception 'origem e destino são o mesmo workspace';
  end if;
  if p_role not in ('owner', 'admin', 'member', 'viewer') then
    raise exception 'papel inválido';
  end if;
  if not exists (select 1 from public.workspaces where id = p_to) then
    raise exception 'workspace de destino não existe';
  end if;
  select role into v_from_role from public.workspace_members where workspace_id = p_from and user_id = p_user;
  if v_from_role is null then
    raise exception 'a pessoa não está no workspace de origem';
  end if;
  -- Não deixa a origem, que ainda tem outras pessoas, sem owner.
  if v_from_role = 'owner'
     and exists (select 1 from public.workspace_members where workspace_id = p_from and user_id <> p_user)
     and not exists (select 1 from public.workspace_members where workspace_id = p_from and user_id <> p_user and role = 'owner') then
    raise exception 'a pessoa é a única owner da origem, que tem outros membros';
  end if;

  -- Contado antes: parte do histórico vai em cascata com os ambientes.
  select count(*) into v_hist from public.request_history where workspace_id = p_from and user_id = p_user;

  v_envs := case when p_with_environments
    then coalesce((select array_agg(id) from public.fluig_environments where workspace_id = p_from and created_by = p_user), '{}')
    else '{}' end;
  v_cols := coalesce((select array_agg(id) from public.collections where workspace_id = p_from and created_by = p_user), '{}');

  if exists (
    select 1 from public.fluig_environments e
    join public.fluig_environments t on t.workspace_id = p_to and t.name = e.name
    where e.id = any (v_envs)
  ) then
    raise exception 'já existe no destino um ambiente com o mesmo nome de um ambiente da pessoa';
  end if;

  -- Participação: entra no destino (mantém o papel maior se já estiver lá) e sai da origem.
  insert into public.workspace_members (workspace_id, user_id, role)
  values (p_to, p_user, p_role)
  on conflict (workspace_id, user_id) do update set role = excluded.role;
  delete from public.workspace_members where workspace_id = p_from and user_id = p_user;

  -- Vínculos com ambientes que não acompanham a pessoa.
  update public.saved_requests set environment_id = null
    where workspace_id = p_from and environment_id = any (v_envs) and not (collection_id = any (v_cols));
  update public.saved_requests set environment_id = null
    where workspace_id = p_from and collection_id = any (v_cols) and environment_id is not null and not (environment_id = any (v_envs));
  update public.request_history set environment_id = null
    where workspace_id = p_from and environment_id = any (v_envs) and user_id <> p_user;
  update public.request_history set environment_id = null
    where workspace_id = p_from and user_id = p_user and environment_id is not null and not (environment_id = any (v_envs));

  -- Requisições salvas das coleções da pessoa ligadas aos ambientes dela: guarda o vínculo, solta
  -- durante a troca (coleção e ambiente mudam em comandos separados) e devolve no fim.
  create temporary table if not exists pg_temp.tm_saved_env (id uuid primary key, environment_id uuid) on commit drop;
  delete from pg_temp.tm_saved_env;
  insert into pg_temp.tm_saved_env (id, environment_id)
    select id, environment_id from public.saved_requests
    where workspace_id = p_from and collection_id = any (v_cols) and environment_id = any (v_envs);
  update public.saved_requests s set environment_id = null from pg_temp.tm_saved_env t where s.id = t.id;

  -- Ambientes (coletas, avisos e o histórico da pessoa neles vão pela FK em cascata).
  update public.widget_tokens set workspace_id = p_to where environment_id = any (v_envs);
  update public.fluig_environments set workspace_id = p_to where id = any (v_envs);
  get diagnostics n = row_count; v_count := v_count || jsonb_build_object('ambientes', n);

  -- Coleções (requisições salvas em cascata) e o vínculo devolvido.
  update public.collections set workspace_id = p_to where id = any (v_cols);
  get diagnostics n = row_count; v_count := v_count || jsonb_build_object('colecoes', n);
  update public.saved_requests s set environment_id = t.environment_id from pg_temp.tm_saved_env t where s.id = t.id;

  update public.soap_wsdls set workspace_id = p_to where workspace_id = p_from and created_by = p_user;
  get diagnostics n = row_count; v_count := v_count || jsonb_build_object('wsdls', n);

  update public.ai_conversations set workspace_id = p_to where workspace_id = p_from and user_id = p_user;
  get diagnostics n = row_count; v_count := v_count || jsonb_build_object('conversas', n);

  update public.request_history set workspace_id = p_to where workspace_id = p_from and user_id = p_user;
  v_count := v_count || jsonb_build_object('historico', v_hist);

  update public.diagnostics set workspace_id = p_to where workspace_id = p_from and user_id = p_user;
  get diagnostics n = row_count; v_count := v_count || jsonb_build_object('diagnosticos', n);

  update public.ai_feedback set workspace_id = p_to where workspace_id = p_from and user_id = p_user;
  get diagnostics n = row_count; v_count := v_count || jsonb_build_object('avaliacoes', n);

  return v_count;
end;
$$;
revoke all on function public.transfer_member(uuid, uuid, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.transfer_member(uuid, uuid, uuid, text, boolean) to service_role;
