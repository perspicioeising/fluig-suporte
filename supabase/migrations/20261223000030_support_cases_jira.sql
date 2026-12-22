-- 0030 · Casos do Jira (Apoio e Manutenção) ao lado dos tickets do Zendesk. Idempotente. Depende da 0027.
--
-- support_cases: origem do caso (ticket, apoio, manutencao, melhoria) e as versões em que a correção
--                saiu (manutenção; vêm do Jira, não da IA).
-- support_case_refs: passa a aceitar system = 'jira' e guarda os tickets do Zendesk ligados à issue.

alter table public.support_cases add column if not exists origin text not null default 'ticket';
alter table public.support_cases add column if not exists fixed_in text[] not null default '{}';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'support_cases_origin_check') then
    alter table public.support_cases
      add constraint support_cases_origin_check check (origin in ('ticket', 'apoio', 'manutencao', 'melhoria', 'outro'));
  end if;
end $$;
create index if not exists support_cases_origin on public.support_cases (origin);

alter table public.support_case_refs drop constraint if exists support_case_refs_system_check;
alter table public.support_case_refs add constraint support_case_refs_system_check check (system in ('zendesk', 'jira'));
alter table public.support_case_refs add column if not exists zendesk_ids text[] not null default '{}';
