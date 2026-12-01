-- Linha do tempo do Monitoramento: mais indicadores em cada coleta guardada.
-- Idempotente: pode ser aplicada mais de uma vez no SQL Editor. Depende da 20261201000008.
-- Enquanto não for aplicada, o app grava e mostra só os indicadores antigos.
alter table public.monitoring_snapshots
  -- Maior uso do Old Gen desde que a JVM subiu (peakUsage do relatório): pega picos entre coletas.
  add column if not exists heap_peak     bigint,
  add column if not exists metaspace_used bigint,
  add column if not exists metaspace_max  bigint,
  -- Pico de threads desde que a JVM subiu.
  add column if not exists threads_peak  integer,
  -- Latência do GET /healthCheck, em ms.
  add column if not exists health_ms     integer;
