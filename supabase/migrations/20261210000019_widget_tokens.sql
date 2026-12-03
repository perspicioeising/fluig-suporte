-- Tokens do widget do Fluig: o Fluig do cliente chama a API do Hubble (/api/widget/v1/*) pelo
-- Cadastro de Serviços (Custom Authentication), com um token ligado a UM ambiente. Idempotente.
-- Depende da 0004 (fluig_environments) e da 0001 (has_workspace_role).
--
-- O token em si nunca é gravado: só o hash SHA-256 (o valor aparece uma vez, ao criar).
-- Gravação e leitura do hash só pelo servidor (service role); owner/admin listam os tokens do
-- workspace pela tela (sem o hash).

create table if not exists public.widget_tokens (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null references public.workspaces (id) on delete cascade,
  environment_id uuid not null references public.fluig_environments (id) on delete cascade,
  label          text not null check (char_length(label) between 1 and 80),
  token_hash     text not null unique,
  token_prefix   text not null,
  created_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  last_used_at   timestamptz,
  revoked_at     timestamptz
);
create index if not exists widget_tokens_env_idx on public.widget_tokens (environment_id);
create index if not exists widget_tokens_ws_idx on public.widget_tokens (workspace_id);

alter table public.widget_tokens enable row level security;
revoke all on public.widget_tokens from anon;
revoke insert, update, delete on public.widget_tokens from authenticated;
-- O navegador nunca lê o hash (grant por coluna).
revoke select on public.widget_tokens from authenticated;
grant select (id, workspace_id, environment_id, label, token_prefix, created_by, created_at, last_used_at, revoked_at)
  on public.widget_tokens to authenticated;

drop policy if exists "widget_tokens_select_admin" on public.widget_tokens;
create policy "widget_tokens_select_admin" on public.widget_tokens
  for select to authenticated
  using (public.has_workspace_role(workspace_id, array['owner', 'admin']));
