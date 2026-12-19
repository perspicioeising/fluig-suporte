-- Avaliações: origem (usuário ou detecção automática), versão da configuração que gerou a resposta
-- e a avaliação do artigo indicado nos problemas conhecidos. Idempotente. Depende da 0023.
--
--   * origin = 'automatico': o próprio Hubble registrou uma resposta sem informação suficiente
--     (lacuna na base), sem esperar o 👎. Fica fora da % de respostas boas.
--   * meta: versão do app (commit), do prompt e da base do LYNN no momento da avaliação, para
--     saber qual mudança melhorou ou piorou as respostas.
--   * surface 'artigo': "o artigo resolveu?" nos problemas conhecidos da Análise do log.
alter table public.ai_feedback
  add column if not exists origin text not null default 'usuario',
  add column if not exists meta   jsonb not null default '{}'::jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'ai_feedback_origin_check') then
    alter table public.ai_feedback add constraint ai_feedback_origin_check check (origin in ('usuario', 'automatico'));
  end if;
end $$;

alter table public.ai_feedback drop constraint if exists ai_feedback_surface_check;
alter table public.ai_feedback
  add constraint ai_feedback_surface_check check (surface in ('assistente', 'log', 'catalogo', 'artigo'));

create index if not exists ai_feedback_origin_idx on public.ai_feedback (origin, created_at desc);

grant insert (origin, meta) on public.ai_feedback to authenticated;
grant update (origin, meta) on public.ai_feedback to authenticated;
