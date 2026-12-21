-- 0028 · Coleta do Monitoramento também a cada 3 e 5 minutos (15 continua o padrão).
-- Idempotente. Depende das migrations 0010 (pg_cron + segredos no Vault) e 0013 (intervalo por ambiente).
--
-- 1. O intervalo passa a aceitar 3, 5, 15, 30 e 60 minutos.
-- 2. O pg_cron passa a chamar a coleta a cada minuto. O app continua decidindo, ambiente por
--    ambiente, se já está na hora de coletar (quem está em 15 min segue coletando a cada 15 min);
--    as chamadas em que nada está devido só consultam a última coleta e respondem.

alter table public.fluig_environments
  drop constraint if exists fluig_environments_monitoring_interval_check;
alter table public.fluig_environments
  add constraint fluig_environments_monitoring_interval_check
  check (monitoring_interval_minutes in (3, 5, 15, 30, 60));

-- cron.schedule com o mesmo nome substitui o job (mesmo corpo da 0013, só muda a frequência).
select cron.schedule(
  'fis-monitoring-collect',
  '* * * * *',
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
