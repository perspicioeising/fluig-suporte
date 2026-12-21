-- 0027 · Casos resolvidos (Zendesk e Jira) para as análises do Hubble.
--
-- Três tabelas:
--   * support_cases        — o caso anonimizado (tipo, título, problema, causa, solução, resposta,
--                            versão, confiança). Sem nada que identifique cliente ou ticket.
--                            Qualquer usuário logado lê (é o que aparece nas análises).
--   * support_case_signals — assinaturas de log do caso (mesma normalização do Explorador), para
--                            ligar um erro do server.log aos casos. Qualquer usuário logado lê.
--   * support_case_refs    — número do ticket, instância, link e issues do Jira. SÓ a equipe da
--                            plataforma e quem participa de um workspace de time TOTVS lê.
-- Gravação: só a importação (service role). Idempotente.

create table if not exists public.support_cases (
  id            uuid primary key default gen_random_uuid(),
  -- Hash da origem (sistema + instância + id do ticket): permite reimportar sem duplicar e sem
  -- expor o número do ticket a quem não pode ver.
  source_hash   text not null unique,
  kind          text not null check (kind in ('erro', 'duvida', 'indefinido')),
  title         text not null,
  problem       jsonb,
  cause         jsonb,
  resolution    jsonb,
  answer        jsonb,
  fluig_version text,
  group_name    text,
  solved_at     date,
  confidence    numeric(3, 2) not null default 0 check (confidence between 0 and 1),
  notes         text[] not null default '{}',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists support_cases_kind_conf on public.support_cases (kind, confidence desc);

create table if not exists public.support_case_signals (
  case_id uuid not null references public.support_cases (id) on delete cascade,
  level   text not null,
  norm    text not null,
  message text not null,
  primary key (case_id, norm)
);
create index if not exists support_case_signals_norm on public.support_case_signals (norm);

create table if not exists public.support_case_refs (
  case_id     uuid primary key references public.support_cases (id) on delete cascade,
  system      text not null check (system in ('zendesk')),
  instance    text,
  external_id text not null,
  url         text,
  jira_keys   text[] not null default '{}'
);

-- Quem vê a referência do ticket: equipe da plataforma ou membro de um workspace de time TOTVS.
create or replace function private.can_see_case_refs()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.platform_staff s where s.user_id = (select auth.uid()))
      or exists (
           select 1
           from public.workspace_members m
           join public.workspaces w on w.id = m.workspace_id
           where m.user_id = (select auth.uid()) and w.kind = 'time' and w.archived_at is null
         )
$$;
revoke all on function private.can_see_case_refs() from public, anon;
grant execute on function private.can_see_case_refs() to authenticated, service_role;

alter table public.support_cases enable row level security;
alter table public.support_case_signals enable row level security;
alter table public.support_case_refs enable row level security;

revoke all on public.support_cases, public.support_case_signals, public.support_case_refs from anon, authenticated;
grant select on public.support_cases, public.support_case_signals, public.support_case_refs to authenticated;

drop policy if exists "support_cases_select" on public.support_cases;
create policy "support_cases_select" on public.support_cases for select to authenticated using (true);

drop policy if exists "support_case_signals_select" on public.support_case_signals;
create policy "support_case_signals_select" on public.support_case_signals for select to authenticated using (true);

drop policy if exists "support_case_refs_select" on public.support_case_refs;
create policy "support_case_refs_select" on public.support_case_refs for select to authenticated using ((select private.can_see_case_refs()));
