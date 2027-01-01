# Modelos de e-mail do Supabase Auth

Cole cada arquivo em **Supabase › Authentication › Emails › Templates** (aba *Source*) e use o assunto da tabela.

| Modelo no Supabase | Arquivo | Assunto |
|---|---|---|
| Confirm signup | `confirmation.html` | Confirme seu e-mail no Fluig Hubble |
| Invite user | `invite.html` | Você foi convidado para o Fluig Hubble |
| Magic link | `magic_link.html` | Seu link de acesso ao Fluig Hubble |
| Change email address | `email_change.html` | Confirme a troca de e-mail no Fluig Hubble |
| Reset password | `recovery.html` | Redefina sua senha do Fluig Hubble |
| Reauthentication | `reauthentication.html` | Seu código de confirmação do Fluig Hubble |

## Como os links funcionam

Os botões apontam para `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=...` (padrão SSR do Supabase), tratado por `src/app/auth/confirm/route.ts`:

- `invite` e `recovery` → `/definir-senha`;
- `email` (cadastro e magic link) e `email_change` → `/dashboard`.

Esse formato funciona mesmo quando o e-mail é aberto em outro navegador ou dispositivo (o `{{ .ConfirmationURL }}` padrão depende do PKCE do navegador que pediu).

## Pré-requisitos

Em **Authentication › URL Configuration**:

- **Site URL:** `https://www.fluighubble.com.br` (é o `{{ .SiteURL }}` dos modelos);
- **Redirect URLs:** `https://www.fluighubble.com.br/**` e, para testes locais, `http://localhost:3000/**`.
