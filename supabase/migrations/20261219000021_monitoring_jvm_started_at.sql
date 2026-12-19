-- Monitoramento: horário em que a JVM do Fluig iniciou, em cada coleta guardada.
-- Idempotente: pode ser aplicada mais de uma vez no SQL Editor. Depende da 20261209000018.
-- Com ele, a linha do tempo marca cada reinício no horário exato (o início mudou entre duas
-- coletas do mesmo nó). Enquanto não for aplicada, o app deduz o reinício pelos picos da JVM.
alter table public.monitoring_snapshots
  -- RUNTIME.startTime do relatório de monitoramento (início da JVM).
  add column if not exists jvm_started_at timestamptz;
