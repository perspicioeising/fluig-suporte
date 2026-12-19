-- Monitoramento: coleta agendada passa a ser a cada 15 minutos por padrão (antes, 1 hora).
-- Idempotente: pode ser aplicada mais de uma vez no SQL Editor. Depende da 20261205000013.
-- Vale para os ambientes cadastrados daqui em diante; o intervalo de cada ambiente é escolhido
-- no cadastro (Ambientes > editar).
alter table public.fluig_environments
  alter column monitoring_interval_minutes set default 15;

-- Opcional: levar para 15 min os ambientes que ainda estão no padrão antigo (1 hora).
-- Descomente se quiser aplicar a todos; quem escolheu 1 hora de propósito também muda.
-- update public.fluig_environments set monitoring_interval_minutes = 15 where monitoring_interval_minutes = 60;
