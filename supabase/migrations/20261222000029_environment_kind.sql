-- 0029 · Tipo do ambiente: de cliente ou de teste do time TOTVS. Idempotente.
--
-- Coluna environment_kind ('cliente' | 'teste', padrão 'teste'). Não é sensível: o navegador lê;
-- só owner/admin alteram (policy environments_update), como o intervalo da coleta.

alter table public.fluig_environments
  add column if not exists environment_kind text not null default 'teste';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'fluig_environments_environment_kind_check') then
    alter table public.fluig_environments
      add constraint fluig_environments_environment_kind_check check (environment_kind in ('cliente', 'teste'));
  end if;
end $$;

grant select (environment_kind) on public.fluig_environments to authenticated;
grant update (environment_kind) on public.fluig_environments to authenticated;

-- Classificação inicial (TOTVS - SUPORTE PADRÃO): os ambientes de clientes, pelo endereço.
-- Os demais continuam como teste do time.
update public.fluig_environments e
set environment_kind = 'cliente'
from public.workspaces w
where w.id = e.workspace_id
  and w.name = 'TOTVS - SUPORTE PADRÃO'
  and e.environment_kind <> 'cliente'
  and (
       e.base_url ilike '%://empresacinemas169396.%'
    or e.base_url ilike '%://cinemassaoluiz.%'
    or e.base_url ilike '%://ecopower-dev.%'
    or e.base_url ilike '%://fluig.ecopower.com.br%'
    or e.base_url ilike '%://fluig.ce.sebrae.com.br%'
  );
