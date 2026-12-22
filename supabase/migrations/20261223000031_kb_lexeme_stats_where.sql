-- 0031: corrige refresh_kb_lexeme_stats (migration 0020).
-- Chamada pela API (PostgREST), a função falhava com "DELETE requires a WHERE clause"
-- (extensão pg_safeupdate do Supabase). Assim, a estatística de palavras da busca só era
-- calculada na aplicação manual da 0020 e não acompanhava as importações seguintes.
-- Idempotente.

create or replace function public.refresh_kb_lexeme_stats()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  delete from public.kb_lexeme_stats where true;
  insert into public.kb_lexeme_stats (word, ndoc)
    select word, ndoc from ts_stat('select fts from public.kb_chunks');
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.refresh_kb_lexeme_stats() from public, anon, authenticated;
grant execute on function public.refresh_kb_lexeme_stats() to service_role;

-- Recalcula já com a base atual.
select public.refresh_kb_lexeme_stats();
