-- =============================================================================
-- 0020: Desempenho e relevância da busca da base + índices sugeridos pelos Advisors
-- Executar após a 0019. Idempotente.
--
-- Por quê: com a base completa (~13 mil trechos), search_kb_chunks somava 56% do tempo do banco
-- (média ~0,5 s, picos de 5 s). A busca junta as palavras da pergunta com OU; palavras quase
-- onipresentes ("fluig", "plataforma") casavam com quase todos os trechos, e para cada um o
-- Postgres calculava a relevância e carregava o texto inteiro só para ordenar. Além de lento,
-- favorecia trechos que repetem essas palavras (o artigo "10 dicas para turbinar..." nem aparecia).
--
-- O que muda:
--  1. kb_lexeme_stats: em quantos trechos cada palavra aparece (ts_stat), atualizada pela
--     importação (refresh_kb_lexeme_stats, só service role).
--  2. search_kb_chunks: ignora palavras presentes em mais de 15% dos trechos (se todas forem
--     comuns, usa as 2 mais raras); pontua pela raridade das palavras presentes (IDF) mais a
--     relevância do ts_rank_cd; dá bônus quando as palavras estão no título; ordena em duas etapas
--     (só ids, depois o texto dos escolhidos). Sem estatística, usa todas as palavras.
--     Mesma assinatura e mesmas colunas: o app não muda.
--  3. Índices: chaves estrangeiras sem índice e ordenações apontadas pelo Performance Advisor.
-- =============================================================================

-- 1. Frequência das palavras na base -----------------------------------------
create table if not exists public.kb_lexeme_stats (
  word  text primary key,
  ndoc  integer not null
);

alter table public.kb_lexeme_stats enable row level security;
revoke all on public.kb_lexeme_stats from anon;
revoke insert, update, delete on public.kb_lexeme_stats from authenticated;
-- Só contagens de palavras da documentação oficial (já legível por qualquer usuário logado).
drop policy if exists "kb_lexeme_stats_read" on public.kb_lexeme_stats;
create policy "kb_lexeme_stats_read" on public.kb_lexeme_stats
  for select to authenticated using (true);

create or replace function public.refresh_kb_lexeme_stats()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  delete from public.kb_lexeme_stats;
  insert into public.kb_lexeme_stats (word, ndoc)
    select word, ndoc from ts_stat('select fts from public.kb_chunks');
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.refresh_kb_lexeme_stats() from public, anon, authenticated;
grant execute on function public.refresh_kb_lexeme_stats() to service_role;

-- Primeira carga (as próximas vêm da importação).
select public.refresh_kb_lexeme_stats();

-- 2. Busca --------------------------------------------------------------------
create or replace function public.search_kb_chunks(
  query_text   text,
  match_count  integer default 8
)
returns table (
  chunk_id          uuid,
  document_id       uuid,
  catalog_entry_id  uuid,
  content           text,
  metadata          jsonb,
  source_url        text,
  source_title      text,
  rank              real
)
language sql
stable
set search_path = public, extensions
as $$
  with words as (
    -- Mesmo tratamento do texto indexado: camelCase vira palavras; o dicionário português
    -- tira artigos/preposições e reduz ao radical.
    select distinct t.lexeme as word
    from unnest(
      to_tsvector(
        'portuguese'::regconfig,
        regexp_replace(trim(coalesce(query_text, '')), '([a-z0-9])([A-Z])', '\1 \2', 'g')
      )
    ) as t
  ),
  total as (
    select greatest(count(*), 1)::numeric as n from public.kb_chunks
  ),
  stats as (
    -- Raridade (IDF): palavra rara pesa mais que palavra frequente.
    select w.word,
      coalesce(s.ndoc, 0) as ndoc,
      ln((t.n + 1) / (coalesce(s.ndoc, 0) + 1)) as idf,
      exists (select 1 from public.kb_lexeme_stats) as has_stats,
      t.n
    from words w
    cross join total t
    left join public.kb_lexeme_stats s on s.word = w.word
  ),
  rare as (
    select word, idf from stats where not has_stats or ndoc <= n * 0.15
  ),
  kept as (
    select k.word, k.idf,
      -- Lexema já normalizado: vira tsquery sem passar de novo pelo dicionário.
      quote_literal(k.word)::tsquery as tq
    from (
      select word, idf from rare
      union
      -- Pergunta só com palavras comuns: as duas mais raras ainda servem para buscar.
      select word, idf from (select word, idf from stats order by ndoc asc, word limit 2) r
      where not exists (select 1 from rare)
    ) k
  ),
  q as (
    select (select string_agg(tq::text, ' | ') from kept)::tsquery as tsq
  ),
  candidates as (
    -- Etapa 1: só ids e pontuação (sem carregar o texto dos trechos). Soma da raridade das
    -- palavras presentes no trecho, mais a relevância de posição/densidade do ts_rank_cd.
    select c.id, c.document_id,
      (select sum(k.idf) from kept k where c.fts @@ k.tq) + 2 * ts_rank_cd(c.fts, q.tsq) as score
    from public.kb_chunks c, q
    where q.tsq is not null and c.fts @@ q.tsq
    order by score desc
    limit 300
  ),
  scored as (
    -- Bônus de título: palavras da pergunta no título do documento (também pela raridade).
    select cand.id, cand.document_id, d.url, d.title,
      (cand.score + 0.6 * coalesce((
         select sum(k.idf) from kept k
         where to_tsvector('portuguese'::regconfig, coalesce(d.title, '')) @@ k.tq
       ), 0))::real as rank
    from candidates cand
    join public.kb_documents d on d.id = cand.document_id
    order by rank desc
    limit least(greatest(match_count, 1), 30)
  )
  -- Etapa 2: o texto só dos escolhidos.
  select s.id, s.document_id, c.catalog_entry_id, c.content, c.metadata, s.url, s.title, s.rank
  from scored s
  join public.kb_chunks c on c.id = s.id
  order by s.rank desc;
$$;

revoke all on function public.search_kb_chunks(text, integer) from public, anon;
grant execute on function public.search_kb_chunks(text, integer) to authenticated, service_role;

-- 3. Índices apontados pelo Performance Advisor ---------------------------------
-- Chaves estrangeiras sem índice (apagar um usuário varre a tabela inteira sem eles).
create index if not exists platform_staff_created_by_idx on private.platform_staff (created_by);
create index if not exists widget_tokens_created_by_idx on public.widget_tokens (created_by);
-- Lista da base de conhecimento ordenada por título.
create index if not exists kb_documents_title_idx on public.kb_documents (title);
-- Últimas coletas de vários ambientes (Início e semáforo), ordenadas por data.
create index if not exists monitoring_snapshots_collected_idx on public.monitoring_snapshots (collected_at desc);
