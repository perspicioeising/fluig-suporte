-- Tradução para português dos textos do catálogo que a documentação oficial publica em inglês.
-- Idempotente. O texto original continua nas colunas atuais; a tradução fica ao lado e é marcada na tela.
-- translation_hash = hash do texto original traduzido: se a documentação mudar, a tradução é refeita.

alter table public.catalog_entries add column if not exists summary_pt text;
alter table public.catalog_entries add column if not exists description_pt text;
alter table public.catalog_entries add column if not exists translation_hash text;

alter table public.catalog_parameters add column if not exists description_pt text;
alter table public.catalog_parameters add column if not exists translation_hash text;
