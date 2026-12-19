-- Avaliação das respostas da IA (👍/👎) no assistente, no chat da Análise do log e no catálogo.
-- Idempotente: pode ser aplicada mais de uma vez no SQL Editor. Depende da 0017 (platform_role).
--
-- Regras:
--   * Qualquer usuário avalia respostas do próprio workspace; vê, troca e apaga só as próprias.
--   * A equipe da plataforma (private.platform_staff) lê todas, para revisar. A revisão (status)
--     é gravada pelo servidor depois de conferir o papel de plataforma (service role).
--   * Pergunta e resposta chegam anonimizadas pelo app (segredos, e-mails, documentos, IPs e
--     domínios de cliente) e expiram em 90 dias (expires_at).
create table if not exists public.ai_feedback (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- assistente = Assistente IA; log = chat da Análise do log; catalogo = assistente do catálogo
  surface      text not null check (surface in ('assistente', 'log', 'catalogo')),
  -- Identifica a resposta avaliada (id da mensagem ou do turno): uma avaliação por resposta e usuário.
  message_key  text not null check (char_length(message_key) between 1 and 100),
  rating       smallint not null check (rating in (-1, 1)),
  reason       text check (reason in ('incorreta', 'incompleta', 'fonte', 'desatualizada', 'nao_respondeu', 'outro')),
  comment      text check (char_length(comment) <= 1000),
  question     text check (char_length(question) <= 4000),
  answer       text check (char_length(answer) <= 12000),
  sources      jsonb not null default '[]'::jsonb,
  status       text not null default 'novo' check (status in ('novo', 'revisado', 'virou_teste', 'descartado')),
  review_note  text check (char_length(review_note) <= 2000),
  reviewed_by  uuid references auth.users (id) on delete set null,
  reviewed_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '90 days',
  unique (user_id, surface, message_key)
);

create index if not exists ai_feedback_review_idx on public.ai_feedback (status, created_at desc);
create index if not exists ai_feedback_surface_idx on public.ai_feedback (surface, created_at desc);
create index if not exists ai_feedback_workspace_idx on public.ai_feedback (workspace_id);

alter table public.ai_feedback enable row level security;

drop policy if exists ai_feedback_select on public.ai_feedback;
create policy ai_feedback_select on public.ai_feedback for select to authenticated
  using (user_id = (select auth.uid()) or (select public.platform_role()) is not null);

drop policy if exists ai_feedback_insert on public.ai_feedback;
create policy ai_feedback_insert on public.ai_feedback for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_workspace_member(workspace_id) and status = 'novo');

drop policy if exists ai_feedback_update on public.ai_feedback;
create policy ai_feedback_update on public.ai_feedback for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists ai_feedback_delete on public.ai_feedback;
create policy ai_feedback_delete on public.ai_feedback for delete to authenticated
  using (user_id = (select auth.uid()));

-- O usuário só altera a própria avaliação (nota, motivo, comentário e o conteúdo avaliado); os
-- campos de revisão ficam só para o servidor.
revoke all on public.ai_feedback from anon, authenticated;
grant select, delete on public.ai_feedback to authenticated;
grant insert (workspace_id, surface, message_key, rating, reason, comment, question, answer, sources) on public.ai_feedback to authenticated;
grant update (rating, reason, comment, question, answer, sources, updated_at, expires_at) on public.ai_feedback to authenticated;
