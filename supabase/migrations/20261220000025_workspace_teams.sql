-- Workspaces de times e clientes, links de convite, transferência pelo staff. Idempotente.
-- Depende da 0017 (private.platform_staff e handle_new_user) e da 0019 (widget_tokens).
--
-- O que muda:
--   * workspaces.kind: 'time' (times TOTVS: Suporte, Prime, Cloud, Consultoria...), 'cliente' ou
--     'pessoal' (criado no cadastro). workspaces.archived_at: arquivado (some das listas e do
--     workspace ativo; nada é apagado).
--   * Cadastro sem convite: só e-mail de fora da TOTVS ganha workspace pessoal. Quem é da TOTVS
--     (totvs.com.br e subdomínios, totvs.com, fluig.com) entra sem workspace e pede o convite do time.
--     Cadastro feito por link de convite também não ganha workspace pessoal.
--   * public.workspace_invites: links de convite (só o hash do token é gravado). Lidos e gravados
--     só pelo servidor (service role), depois da checagem de permissão no app.
--   * public.move_environment(): o staff move um ambiente para outro workspace levando as coletas,
--     os avisos e os tokens do widget; histórico e requisições salvas ficam onde estão, sem o vínculo.
--   * Leitura e escrita por RLS continuam iguais.

-- ---------------------------------------------------------------------------------------------
-- Tipo e arquivamento do workspace
-- ---------------------------------------------------------------------------------------------
alter table public.workspaces add column if not exists kind text not null default 'cliente';
alter table public.workspaces add column if not exists archived_at timestamptz;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'workspaces_kind_check') then
    alter table public.workspaces add constraint workspaces_kind_check check (kind in ('time', 'cliente', 'pessoal'));
  end if;
end $$;

-- Os criados no cadastro têm o nome "<pessoa> - workspace".
update public.workspaces set kind = 'pessoal' where kind = 'cliente' and name like '% - workspace';

-- ---------------------------------------------------------------------------------------------
-- E-mail da TOTVS (sem workspace pessoal no cadastro)
-- ---------------------------------------------------------------------------------------------
create or replace function private.is_totvs_email(email text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select lower(coalesce(email, '')) ~ '@([a-z0-9-]+\.)*(totvs\.com\.br|totvs\.com|fluig\.com)$'
$$;
revoke all on function private.is_totvs_email(text) from public, anon;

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

  -- Convite por e-mail (invited_at, só o servidor preenche) ou por link (o token é conferido
  -- depois, no aceite): a pessoa entra no workspace do convite, sem workspace pessoal.
  if new.invited_at is not null or nullif(new.raw_user_meta_data ->> 'invite', '') is not null then
    return new;
  end if;

  -- Times TOTVS usam o workspace do time: quem é da TOTVS pede o convite.
  if private.is_totvs_email(new.email) then
    return new;
  end if;

  insert into public.workspaces (name, created_by, kind)
  values (coalesce(display_name, split_part(new.email, '@', 1), 'Meu workspace') || ' - workspace', new.id, 'pessoal')
  returning id into new_workspace_id;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (new_workspace_id, new.id, 'owner');

  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Links de convite
-- ---------------------------------------------------------------------------------------------
create table if not exists public.workspace_invites (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null references public.workspaces (id) on delete cascade,
  -- SHA-256 do token (hex). O token só aparece uma vez, na criação.
  token_hash     text not null unique,
  -- Início do token, para reconhecer o link na tela sem revelá-lo.
  token_prefix   text not null,
  role           text not null default 'member' check (role in ('admin', 'member', 'viewer')),
  -- Domínio aceito (ex.: totvs.com.br, vale também para subdomínios). Null = qualquer e-mail.
  allowed_domain text,
  expires_at     timestamptz not null,
  max_uses       integer check (max_uses is null or max_uses > 0),
  uses           integer not null default 0,
  revoked_at     timestamptz,
  created_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now()
);
create index if not exists workspace_invites_ws_idx on public.workspace_invites (workspace_id, created_at desc);
alter table public.workspace_invites enable row level security;
-- Sem policies: só o servidor (service role) lê e grava, depois de conferir owner/admin ou staff.
revoke all on public.workspace_invites from anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Mover ambiente de workspace (staff): coletas e avisos acompanham pela FK com ON UPDATE CASCADE.
-- ---------------------------------------------------------------------------------------------
do $$
declare
  t text;
  c text;
begin
  foreach t in array array['monitoring_snapshots', 'notifications'] loop
    for c in
      select conname from pg_constraint
      where conrelid = format('public.%I', t)::regclass and contype = 'f' and confrelid = 'public.fluig_environments'::regclass
    loop
      execute format('alter table public.%I drop constraint %I', t, c);
    end loop;
    execute format(
      'alter table public.%I add constraint %I foreign key (environment_id, workspace_id) references public.fluig_environments (id, workspace_id) on delete cascade on update cascade',
      t, t || '_env_ws_fkey'
    );
  end loop;
end $$;

create or replace function public.move_environment(env uuid, target uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.workspaces w where w.id = target) then
    raise exception 'workspace de destino não existe';
  end if;
  if not exists (select 1 from public.fluig_environments e where e.id = env) then
    raise exception 'ambiente não existe';
  end if;
  if exists (
    select 1 from public.fluig_environments e
    where e.workspace_id = target and e.id <> env
      and e.name = (select x.name from public.fluig_environments x where x.id = env)
  ) then
    raise exception 'já existe um ambiente com esse nome no workspace de destino';
  end if;
  -- Histórico e requisições salvas pertencem ao workspace de quem executou: ficam lá, sem o vínculo.
  update public.saved_requests set environment_id = null where environment_id = env;
  update public.request_history set environment_id = null where environment_id = env;
  update public.widget_tokens set workspace_id = target where environment_id = env;
  -- Coletas e avisos vão junto (ON UPDATE CASCADE).
  update public.fluig_environments set workspace_id = target where id = env;
end;
$$;
revoke all on function public.move_environment(uuid, uuid) from public, anon, authenticated;
grant execute on function public.move_environment(uuid, uuid) to service_role;
