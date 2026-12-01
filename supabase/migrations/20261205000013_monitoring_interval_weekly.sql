-- Monitoramento: intervalo de coleta por ambiente (15, 30 ou 60 min) e resumo semanal no Google Chat.
-- Idempotente. Depende das migrations 0008 (histórico) e 0010 (pg_cron + segredos no Vault).
--
-- O pg_cron passa a chamar a coleta a cada 15 minutos; o app decide, ambiente por ambiente, se já
-- está na hora de coletar (padrão: 60 min, igual ao comportamento anterior). Assim o intervalo é
-- escolhido na tela do Monitoramento, sem mexer no cron.

alter table public.fluig_environments
  add column if not exists monitoring_interval_minutes smallint not null default 60;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'fluig_environments_monitoring_interval_check'
  ) then
    alter table public.fluig_environments
      add constraint fluig_environments_monitoring_interval_check
      check (monitoring_interval_minutes in (15, 30, 60));
  end if;
end $$;

-- A coluna não é sensível: o navegador pode ler; só owner/admin alteram (policy environments_update).
grant select (monitoring_interval_minutes) on public.fluig_environments to authenticated;
grant update (monitoring_interval_minutes) on public.fluig_environments to authenticated;

-- Coleta: de hora em hora (minuto 7) passa a ser a cada 15 minutos (minutos 7, 22, 37 e 52).
-- cron.schedule com o mesmo nome substitui o job.
select cron.schedule(
  'fis-monitoring-collect',
  '7,22,37,52 * * * *',
  $job$
  select net.http_get(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'fis_cron_url'),
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'fis_cron_secret')
    ),
    timeout_milliseconds := 60000
  )
  where exists (select 1 from vault.decrypted_secrets where name = 'fis_cron_url')
    and exists (select 1 from vault.decrypted_secrets where name = 'fis_cron_secret');
  $job$
);

-- Resumo semanal: segunda-feira às 11:00 UTC (08:00 em Brasília), uma mensagem no Google Chat
-- com os destaques dos últimos 7 dias de cada ambiente.
select cron.schedule(
  'fis-monitoring-weekly',
  '0 11 * * 1',
  $job$
  select net.http_get(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'fis_cron_url') || '?resumo=semanal',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'fis_cron_secret')
    ),
    timeout_milliseconds := 60000
  )
  where exists (select 1 from vault.decrypted_secrets where name = 'fis_cron_url')
    and exists (select 1 from vault.decrypted_secrets where name = 'fis_cron_secret');
  $job$
);
