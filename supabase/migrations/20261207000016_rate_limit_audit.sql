-- Limite de uso compartilhado entre instâncias do servidor e trilha de auditoria. Idempotente.
-- Depende da 0015 (schema private) e da 0010 (pg_cron).

-- ---------------------------------------------------------------------------------------------
-- Limite de uso (janela fixa). A Vercel roda várias instâncias: contador em memória não serve.
-- Só o servidor (service role) chama; nada fica exposto para anon/authenticated.
-- ---------------------------------------------------------------------------------------------
create table if not exists private.rate_limits (
  key          text        not null,
  window_start timestamptz not null,
  hits         integer     not null default 0,
  primary key (key, window_start)
);
revoke all on private.rate_limits from public, anon, authenticated;

create or replace function public.rate_limit_hit(p_key text, p_window_seconds integer, p_max integer)
returns table (allowed boolean, hits integer, reset_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  w timestamptz := to_timestamp((floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds)::double precision);
  n integer;
begin
  insert into private.rate_limits as r (key, window_start, hits)
  values (left(p_key, 200), w, 1)
  on conflict (key, window_start) do update set hits = r.hits + 1
  returning r.hits into n;
  return query select n <= p_max, n, w + make_interval(secs => p_window_seconds);
end $$;

revoke all on function public.rate_limit_hit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, integer, integer) to service_role;

-- ---------------------------------------------------------------------------------------------
-- Auditoria: quem fez o quê, em qual ambiente. Gravada só pelo servidor (service role);
-- owner/admin do workspace leem. Ninguém altera nem apaga pela API.
-- ---------------------------------------------------------------------------------------------
create table if not exists public.audit_events (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null references public.workspaces (id) on delete cascade,
  user_id        uuid references auth.users (id) on delete set null,
  environment_id uuid,
  action         text not null,
  detail         jsonb not null default '{}'::jsonb,
  ip             text,
  created_at     timestamptz not null default now()
);
create index if not exists audit_events_ws_time_idx on public.audit_events (workspace_id, created_at desc);
create index if not exists audit_events_user_idx on public.audit_events (user_id);
create index if not exists audit_events_env_idx on public.audit_events (environment_id);

alter table public.audit_events enable row level security;
revoke all on public.audit_events from anon;
revoke insert, update, delete on public.audit_events from authenticated;

drop policy if exists "audit_events_select_admin" on public.audit_events;
create policy "audit_events_select_admin" on public.audit_events
  for select to authenticated
  using (public.has_workspace_role(workspace_id, array['owner', 'admin']));

-- ---------------------------------------------------------------------------------------------
-- Limpeza diária: janelas de limite com mais de 1 dia; auditoria fica 365 dias.
-- ---------------------------------------------------------------------------------------------
select cron.schedule(
  'fis-security-retention',
  '27 3 * * *',
  $job$
  delete from private.rate_limits where window_start < now() - interval '1 day';
  delete from public.audit_events where created_at < now() - interval '365 days';
  $job$
);
