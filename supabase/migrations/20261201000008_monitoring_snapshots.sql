-- Histórico de métricas do Monitoramento (tendência e projeção de disco).
-- Idempotente: pode ser aplicada mais de uma vez no SQL Editor.
-- Guarda só números agregados da coleta (nada de credenciais, artefatos ou corpo das respostas).

create table if not exists public.monitoring_snapshots (
  id               uuid primary key default gen_random_uuid(),
  workspace_id     uuid not null references public.workspaces (id) on delete cascade,
  environment_id   uuid not null,
  collected_at     timestamptz not null default now(),
  status           text not null check (status in ('ok', 'atencao', 'critico')),
  heap_used        bigint,
  heap_max         bigint,
  memory_used      bigint,
  memory_total     bigint,
  disk_used        bigint,
  disk_total       bigint,
  log_size         bigint,
  connected_users  integer,
  threads          integer,
  alerts           integer not null default 0,
  services_failing integer,
  -- 'manual' = coleta aberta na tela; 'agendada' = rotina diária do servidor.
  source           text not null default 'manual' check (source in ('manual', 'agendada')),
  foreign key (environment_id, workspace_id)
    references public.fluig_environments (id, workspace_id) on delete cascade
);

create index if not exists monitoring_snapshots_env_time
  on public.monitoring_snapshots (environment_id, collected_at desc);

alter table public.monitoring_snapshots enable row level security;

drop policy if exists "monitoring_snapshots_select" on public.monitoring_snapshots;
create policy "monitoring_snapshots_select" on public.monitoring_snapshots
  for select to authenticated using (public.is_workspace_member(workspace_id));

drop policy if exists "monitoring_snapshots_insert" on public.monitoring_snapshots;
create policy "monitoring_snapshots_insert" on public.monitoring_snapshots
  for insert to authenticated
  with check (public.has_workspace_role(workspace_id, array['owner', 'admin', 'member']));

-- Histórico é só de inclusão para o usuário: sem update nem delete pela sessão (limpeza é do servidor).
revoke update, delete on public.monitoring_snapshots from authenticated;
