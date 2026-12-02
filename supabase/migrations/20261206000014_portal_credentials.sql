-- Credenciais do portal no mesmo ambiente (usuário, senha e empresa).
-- Idempotente. Permite que um ambiente OAuth 1.0a (API REST) também use Monitoramento, DevTools e
-- SOAP, que exigem a sessão do portal, sem um segundo cadastro Basic para o mesmo servidor.
-- Ambientes Basic continuam usando as próprias credenciais para isso.

alter table public.fluig_environments
  add column if not exists encrypted_portal_credentials text;

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'fluig_environments' and column_name = 'has_portal_credentials'
  ) then
    alter table public.fluig_environments
      add column has_portal_credentials boolean generated always as (encrypted_portal_credentials is not null) stored;
  end if;
end $$;

-- O navegador só vê se existem (nunca o conteúdo). Gravação só pelo servidor (service role).
grant select (has_portal_credentials) on public.fluig_environments to authenticated;
revoke update (encrypted_portal_credentials) on public.fluig_environments from authenticated;
