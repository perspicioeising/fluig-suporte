-- Modelo de acesso do produto: workspace = empresa cliente (HML, PRD... são ambientes dele) e
-- analistas TOTVS com papel de plataforma. Idempotente. Depende da 0015 (schema private) e 0016.
--
-- Regras:
--   * Cliente: só enxerga os workspaces em que é membro (RLS já fazia isso).
--   * Analista TOTVS (platform_staff): LÊ todos os workspaces. NÃO altera nada por padrão; para
--     alterar ambientes/credenciais de um cliente, precisa ser adicionado ao workspace (ação
--     auditada). As escritas continuam exigindo has_workspace_role.
--   * O papel de plataforma só é gravado pelo servidor/SQL (service role): o usuário não consegue
--     se promover, nem pelo cadastro (metadados do usuário são ignorados).
--   * Usuário convidado (auth.users.invited_at preenchido) não ganha workspace pessoal: entra no
--     workspace do cliente que o convidou.

-- ---------------------------------------------------------------------------------------------
-- Analistas TOTVS
-- ---------------------------------------------------------------------------------------------
create table if not exists private.platform_staff (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  -- analyst: lê todos os clientes. admin: também cria clientes e gerencia membros de qualquer cliente.
  role       text not null default 'analyst' check (role in ('analyst', 'admin')),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null
);
revoke all on private.platform_staff from public, anon, authenticated;

create or replace function private.platform_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$ select s.role from private.platform_staff s where s.user_id = (select auth.uid()) $$;

revoke all on function private.platform_role() from public, anon;
grant execute on function private.platform_role() to authenticated, service_role;

-- Casca sem privilégio elevado para o app consultar o próprio papel (rpc).
create or replace function public.platform_role()
returns text
language sql
stable
security invoker
set search_path = ''
as $$ select private.platform_role() $$;
revoke all on function public.platform_role() from public, anon;
grant execute on function public.platform_role() to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Leitura: membro do workspace OU analista TOTVS. Todas as policies de SELECT já usam
-- is_workspace_member, então basta mudar a função (as de escrita usam has_workspace_role).
-- ---------------------------------------------------------------------------------------------
create or replace function private.is_workspace_member(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = (select auth.uid())
  ) or exists (
    select 1 from private.platform_staff s where s.user_id = (select auth.uid())
  );
$$;

-- ---------------------------------------------------------------------------------------------
-- Convidados não ganham workspace pessoal (só perfil). Cadastro aberto continua como antes.
-- ---------------------------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_workspace_id uuid;
  display_name text;
begin
  display_name := nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), '');

  insert into public.profiles (id, full_name, email)
  values (new.id, display_name, new.email)
  on conflict (id) do nothing;

  -- invited_at só é preenchido pelo convite do servidor (admin API); o cadastro não controla.
  if new.invited_at is not null then
    return new;
  end if;

  insert into public.workspaces (name, created_by)
  values (coalesce(display_name, split_part(new.email, '@', 1), 'Meu workspace') || ' - workspace', new.id)
  returning id into new_workspace_id;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (new_workspace_id, new.id, 'owner');

  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Busca de perfis por e-mail fica no servidor (service role). Índice para o convite.
-- ---------------------------------------------------------------------------------------------
create index if not exists profiles_email_lower_idx on public.profiles (lower(email));

-- ---------------------------------------------------------------------------------------------
-- Primeiro analista TOTVS: rode no SQL Editor trocando o e-mail (uma vez):
--   insert into private.platform_staff (user_id, role)
--   select id, 'admin' from auth.users where email = 'seu.email@totvs.com.br'
--   on conflict (user_id) do update set role = excluded.role;
-- ---------------------------------------------------------------------------------------------
