-- Monitoramento: memória total da JVM (heap + non-heap) e nó do cluster em cada coleta guardada.
-- Idempotente: pode ser aplicada mais de uma vez no SQL Editor. Depende da 20261204000012.
-- Enquanto não for aplicada, o app grava e mostra só os indicadores anteriores.
alter table public.monitoring_snapshots
  -- MEMORY."heap-memory-usage": heap inteiro em uso (todas as gerações).
  add column if not exists jvm_heap_used  bigint,
  -- MEMORY."non-heap-memory-usage": metaspace, code cache e demais áreas fora do heap.
  add column if not exists non_heap_used  bigint,
  -- OPERATION_SYSTEM."heap-max-size": limite do heap inteiro (-Xmx). heap_max guarda o do Old Gen.
  add column if not exists jvm_heap_max   bigint,
  -- Sufixo do JSESSIONID (jvmRoute do WildFly), que identifica o nó que atendeu a coleta.
  add column if not exists cluster_node   text;
