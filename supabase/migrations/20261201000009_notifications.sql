-- Notificações do Monitoramento (avisos dentro do app). Idempotente.
-- Gravadas só pelo servidor (service role) quando uma regra de alerta dispara; o usuário lê e marca como lida.

create table if not exists public.notifications (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references public.workspaces (id) on delete cascade,
  environment_id  uuid,
  -- Chave da regra (ex.: disk-high, service-SOLR_SERVER_AVAILABILITY): evita repetir o mesmo aviso.
  alert_key       text not null,
  severity        text not null check (severity in ('alta', 'media', 'baixa')),
  title           text not null,
  detail          text not null,
  created_at      timestamptz not null default now(),
  read_at         timestamptz,
  foreign key (environment_id, workspace_id)
    references public.fluig_environments (id, workspace_id) on delete cascade
);

create index if not exists notifications_ws_time on public.notifications (workspace_id, created_at desc);
create index if not exists notifications_dedup on public.notifications (environment_id, alert_key, created_at desc);

alter table public.notifications enable row level security;

drop policy if exists "notifications_select" on public.notifications;
create policy "notifications_select" on public.notifications
  for select to authenticated using (public.is_workspace_member(workspace_id));

-- Marcar como lida: só a coluna read_at, por quem é membro.
drop policy if exists "notifications_update" on public.notifications;
create policy "notifications_update" on public.notifications
  for update to authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));

revoke insert, update, delete on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;
