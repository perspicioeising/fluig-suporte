-- Coleta agendada do Monitoramento pelo Supabase (pg_cron + pg_net), de hora em hora.
-- Idempotente. Chama a rota /api/cron/monitoring do app com o segredo CRON_SECRET.
--
-- ANTES de aplicar, grave os dois segredos no Vault (uma vez; troque os valores):
--   select vault.create_secret('https://fluig-suporte.vercel.app/api/cron/monitoring', 'fis_cron_url');
--   select vault.create_secret('<o mesmo valor de CRON_SECRET da Vercel>', 'fis_cron_secret');
-- Para trocar depois: select vault.update_secret((select id from vault.secrets where name = 'fis_cron_secret'), '<novo>');

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- cron.schedule com um nome já existente substitui o job (reaplicar não duplica).
select cron.schedule(
  'fis-monitoring-collect',
  '7 * * * *',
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

-- Retenção: histórico de métricas por 30 dias e notificações por 90 dias (todo dia às 03:17 UTC).
select cron.schedule(
  'fis-monitoring-retention',
  '17 3 * * *',
  $job$
  delete from public.monitoring_snapshots where collected_at < now() - interval '30 days';
  delete from public.notifications where created_at < now() - interval '90 days';
  $job$
);
