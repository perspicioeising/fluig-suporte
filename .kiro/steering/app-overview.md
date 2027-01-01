---
inclusion: always
---

# Fluig Hubble — visão geral

Ferramenta web do suporte e do desenvolvimento **TOTVS Fluig**: consulta a documentação oficial, monta e testa integrações (REST, SOAP, SDK), **analisa server.log e arquivos de configuração**, **monitora ambientes** e usa IA com fonte citada. Tudo em **português do Brasil**. Produção: `https://www.fluighubble.com.br` (Vercel; `fluighubble.com.br` faz 308 para o `www`). O domínio antigo `https://fluig-suporte.vercel.app` redireciona (308) para o novo em `next.config.ts`, **exceto** `/api/widget/*` (o Fluig do cliente chama pelo domínio do Cadastro de Serviços e pode não seguir redirecionamento em POST) e `/api/cron/*` (URL no Vault do pg_cron). O nome técnico antigo "Fluig Integration Studio" ainda aparece no `package.json`.

**Nome do produto: "Fluig Hubble"** (`src/lib/brand.ts`, títulos, e-mails, Ajuda, widgets). Identificadores técnicos continuam com `hubble` e **não** mudam: `hubble_painel`/`hubble_app`/`hubble_monitor`/`hubble_datasets` (widgets instalados nos clientes), `dsHubble`, tokens `hbw_`, variáveis `HUBBLE_*`, prefixo `hubble-` e nome "Hubble – documentação Fluig" da base no LYNN (identidade da base em `lynn-kb-core.ts`).

Documentação detalhada (carregada sob demanda, não sempre):
- Banco de dados, RLS e ingestão → `.kiro/steering/database.md` (ativa ao abrir migrations/queries/ingestão)
- Segurança → `.kiro/steering/security.md` (ativa ao abrir `lib/security`, rotas de API, runtime)
- Navegação e UI → `.kiro/steering/ui-navigation.md` (ativa ao abrir componentes/páginas)
- As telas, uma a uma → `.kiro/steering/modules.md` (puxe com `#modules` quando precisar)
- Assistente do log e busca na documentação (RAG) → `.kiro/steering/log-assistant.md` (ativa ao abrir `support/chat`, `assistant/` e `known-issues.ts`)
- Situação do projeto (o que está pronto, dados no banco, lacunas) → `.kiro/steering/project-status.md` (puxe com `#project-status`)
- Para o usuário final: `docs/funcionalidades.md` (manual) e a Ajuda do app (`src/modules/help/content.ts`)

## Princípios que não se quebram

1. **Só documentação oficial.** Catálogo, base do assistente, regras do log e da configuração vêm de fontes oficiais (api.fluig.com, Javadoc do SDK, TDN, Central de Atendimento TOTVS). O que a documentação não diz **não é inventado**: vira marcador (`SUA_SENHA`, `{param}`), "informação insuficiente" ou, quando vem do time de suporte, é marcado como "(Orientação do time de suporte Fluig.)".
2. **O app nunca altera o Fluig sozinho.** Escrita (POST/PUT/PATCH/DELETE e SOAP que não é de leitura) exige liberação explícita no ambiente; o padrão é somente leitura. Monitoramento e DevTools só fazem GET.
3. **Segredos nunca chegam ao navegador.** Service role, chave do LYNN e credenciais dos ambientes vivem só no servidor. Credenciais são cifradas (AES-256-GCM).
4. **Log e configuração não saem do navegador.** server.log e arquivos de configuração são lidos localmente (Web Workers); só resumos sem segredos vão à IA, quando o usuário pede.
5. **RLS em tudo.** Dados isolados por workspace via Row Level Security no Supabase.
6. **Entrada da URL é não confiável.** Todo `searchParams`/payload passa por Zod com `.catch(...)` para descartar valores inválidos.

## Pilha

- **Next.js 16.4.5** (App Router, **Cache Components** / `cacheComponents: true`). Consequências práticas:
  - Quem lê `cookies()`, `usePathname()` ou `searchParams` precisa estar sob `<Suspense>`.
  - Middleware é **`src/proxy.ts`** (não `middleware.ts`).
  - Tipos de rota por `npx next typegen` (`PageProps<"/x">`, `LayoutProps<"/">`) — rodar após criar/renomear rotas.
  - **Antes de escrever código Next, leia o guia pertinente em `node_modules/next/dist/docs/`** — esta versão tem mudanças. Veja `AGENTS.md`.
- **React 19** (React Compiler ativo no ESLint), **Tailwind 4** (config no CSS via `@theme`/`@custom-variant`, sem `tailwind.config`), **Zod 4**.
- **@supabase/ssr** (auth + Postgres + Storage + pg_cron), **cheerio** + **fast-xml-parser**, **fflate** (zip do log baixado do Fluig), **react-markdown** + **remark-gfm**, **lucide-react**.
- **IA: LYNN (TOTVS).** Um agente próprio no LYNN responde Assistente, Diagnóstico, chat do log, juiz da avaliação e tradução do catálogo. Busca semântica opcional numa base do LYNN ("Hubble – documentação Fluig"), somada à busca por palavras-chave do Supabase.
- Em rede corporativa com inspeção TLS, Node precisa de `--use-system-ca`.

## Variáveis de ambiente (`.env.example`)

| Variável | Escopo | Uso |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` | público | Conexão do navegador com o Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | **servidor** | Credenciais cifradas, Storage, ingestão, índice de citações. **Nunca** com `NEXT_PUBLIC` |
| `LYNN_API_KEY`, `LYNN_PROJECT`, `LYNN_AGENT_ID`, `LYNN_BASE_URL` | **servidor** | Agente de IA no LYNN (escopo `agent:run`) |
| `LYNN_KB_ID` | servidor | Base semântica no LYNN (opcional) |
| `LYNN_KB_ADMIN_KEY`, `LYNN_KB_SECRET`, `LYNN_KB_NAME`, `LYNN_KB_DOC_PREFIX`, `LYNN_KB_CONFIG_FROM` | **só na máquina de quem ingere** | Criar/sincronizar a base no LYNN (`--source=lynn-kb`). Nunca na Vercel |
| `CREDENTIALS_ENCRYPTION_KEY` | **servidor** | 32 bytes (64 hex ou base64) para cifrar credenciais dos ambientes |
| `CRON_SECRET` | **servidor** | Coleta agendada do Monitoramento (`/api/cron/monitoring`, chamada pelo pg_cron) |
| `GOOGLE_CHAT_WEBHOOK_URL`, `APP_URL` | servidor | Avisos e resumo semanal no Google Chat (opcional). `APP_URL` = `https://www.fluighubble.com.br` |
| `HUBBLE_EVAL_URL`, `HUBBLE_EVAL_EMAIL`, `HUBBLE_EVAL_PASSWORD` | **só local** | `npm run avaliar` e scripts de verificação (usuário que faz as perguntas) |

## Organização do código

- **`src/app/`** — rotas. Grupo `(app)` (área logada; `layout.tsx` valida sessão + sidebar + cabeçalho) e `(auth)` (login, cadastro, esqueci/definir senha). `app/auth/callback` e `app/auth/confirm` concluem o login. `src/app/page.tsx` redireciona.
- **`src/app/api/*`** — rotas POST/GET do servidor: `tester/execute`, `soap/execute`, `assistant/chat`, `diagnostics/analyze`, `support/chat` (chat do log), `support/solutions` e `support/log-citations` (artigos oficiais do log), `logs/server` (baixar o log do Fluig), `cron/monitoring` (coleta agendada) e `widget/v1/*` (widget do Hubble dentro do Fluig, autenticado por token `hbw_`).
- **`src/modules/<domínio>/`** — a lógica. Padrão por módulo: `queries.ts` (leitura, `import "server-only"`), `actions.ts` (`"use server"`), `schemas.ts`/`types.ts` (Zod + tipos), `components/` (UI). Funções puras (geradores, parsers, regras, redação) ficam em arquivos próprios e são o alvo dos testes. Módulos principais: `catalog`, `builder`, `tester`, `soap`, `assistant`, `diagnostics`, `support` (análise de log e configuração), `monitoring`, `inspector` (DevTools), `history`, `environments`, `feedback` (avaliações), `kb-viewer`, `help`, `workspaces`, `profile`, `notifications`, `widget-api`.
- **`src/lib/`** — `supabase/` (clientes + `env` + `session`), `security/` (crypto, oauth1, ssrf, same-origin, rate limit), `workspace.ts` (workspace ativo + papéis), `utils.ts` (`cn`).
- **`src/components/ui/`** — UI compartilhada (`Panel`, `Tabs`, `CollapsiblePanel`, `LoadingState`...).
- **`scripts/ingest/`** — importação da documentação (máquina do admin, com service role). Detalhes em `database.md`.
- **`scripts/eval/`** — `npm run avaliar`: refaz as perguntas dos casos de teste e mede acerto de fonte (resultados em `scripts/eval/resultados/`).
- **`fluig/`** — o Hubble dentro do portal Fluig. Dois formatos: `npm run build:fluig-widget` gera o widget clássico `hubble_painel` (FTL + JS, fala com o Hubble pelo dataset `dsHubble.js`); `npm run build:fluig-widgets` gera os widgets React `hubble_app` (Análises + Assistente), `hubble_monitor` e `hubble_datasets`, com os MESMOS componentes da web montados em Shadow DOM (`fluig/runtime/`) e versões próprias das server actions em `fluig/adapters/` (mesmos nomes e contratos). Saída em `fluig/dist/` (gitignored). Rotas do servidor: `/api/widget/v1/*`.
- **`scripts/cases/`** — `npm run casos`: leitura (só SELECT) dos casos resolvidos do Zendesk/Jira na LYNN Data (BigQuery) para `support_cases`. **`scripts/*.mjs`** avulsos: planilha de acurácia (`acuracia-assistente`, `formatar-planilha`, `comparar-artigos`), varredura do TDN por console do navegador (`tdn-*`) e o build do Web Worker do log (`build-log-worker.mjs`, roda no `predev`/`prebuild` e gera `public/workers/`, gitignored).
- **`supabase/migrations/`** — SQL idempotente, **aplicado manualmente** pelo usuário no SQL Editor.
- **`docs/`** — manual (`funcionalidades.md`), monitoramento (`configuracao-monitoramento.md`), cenários de configuração (`cenarios-configuracao.md`), mensagens de log da base (`mensagens-de-log-na-base.md`), roadmap e auditorias.

### Clientes Supabase — qual usar

- `lib/supabase/server.ts` — **padrão** em Server Components, queries e actions. Respeita RLS (sessão do usuário).
- `lib/supabase/client.ts` — navegador (poucos casos).
- `lib/supabase/admin.ts` — **service role, só no servidor**. Ignora RLS; usar apenas quando necessário (ex.: `encrypted_credentials`, ingestão, índice de citações em cache).

## Autenticação e autorização

- Login via Supabase Auth. **`src/proxy.ts`** renova a sessão e faz checagem **otimista** de rota (deslogado → `/login`; logado fora das telas públicas → `/dashboard`). Públicas: `/login`, `/signup`, `/esqueci-senha`, `/definir-senha`, `/auth`.
- **Autorização real** é sempre no servidor: `(app)/layout.tsx` chama `supabase.auth.getUser()` e as policies RLS decidem o acesso.
- **Workspace** (`lib/workspace.ts`): a pessoa participa de um ou mais workspaces (`kind`: time/cliente/pessoal). Cadastro comum cria um workspace pessoal; e-mail TOTVS ou convite **não** cria (migration 0025). Tela `/clientes`. Papéis: `owner`, `admin`, `member`, `viewer`. `WRITE_ROLES` = owner/admin/member; `ADMIN_ROLES` = owner/admin.
- **Equipe da plataforma** (`private.platform_staff`): acesso à área `/interno` (fila de avaliações e visualizador da base de conhecimento). Qualquer usuário pode avaliar respostas; só a equipe revisa.

## Fluxo de trabalho esperado

- **Verificar sempre:** `npx next typegen` (após mexer em rotas) → `npx tsc --noEmit` → `npx eslint src` → `npm test` → `npm run build`. O ESLint inclui as regras do React Compiler (ex.: não acessar refs no render, não chamar setState síncrono em efeito) e bloqueia o build. Em 23/12/2026 tudo passava limpo (tsc, eslint sem erros, 535 testes, build); qualquer falha nova é regressão.
- **Testes:** `npm test` (executor nativo do Node + `tsx`, sem framework extra; arquivos em `tests/`). Cobrem funções puras e de segurança. **Não** tocam banco nem Fluig. Teste que importa componente React (`.tsx`) quebra no executor: mova a função pura para um `.ts`.
- **Servidor local de produção:** `node --use-system-ca node_modules/next/dist/bin/next start -p 3100`. `npm run dev`/watchers são processos longos: o usuário roda manualmente.
- **Scripts de verificação são temporários** (E2E, UI via CDP, prévia com esbuild, prototipagem): criar com prefixo `.tl-`, usar e **apagar antes do build** — arquivos `.ts`/`.tsx` avulsos na raiz quebram o `tsc`/build.
- **Migrations o usuário aplica manualmente.** Ao depender de uma coluna nova, verifique a existência e **degrade com elegância** se faltar (padrão já usado em `topics`).
- **Mudou a Ajuda?** Ela também é ingerida na base do assistente: o usuário roda `npm run ingest -- --source=help` (e `--source=lynn-kb` para a base semântica).
- **Commit e push** ao concluir cada entrega (preferência do usuário).
- **Testes contra o banco real** (só leitura) são permitidos: script `.tl-*.mjs` que lê o `.env` e usa a service role via REST do Supabase, ou `.tl-*.mts` com `--conditions=react-server --import tsx` para chamar funções do app (ex.: `retrieveSources`). Nunca imprimir chaves. Nada de escrita sem pedido explícito.
- **Terminal do Windows (Git Bash) nesta máquina:** `node` é um wrapper que falha com "stdout is not a tty" quando a saída é redirecionada junto com `--env-file`; use `"/c/Program Files/nodejs/node.exe"`. A saída do terminal às vezes chega atrasada (mostra a do comando anterior) e heredocs longos podem travar: prefira escrever o script com a ferramenta de arquivo e gravar a saída em `.tl-*.txt` para ler depois. `sleep`/processos em segundo plano com `sh -c` podem falhar por fork do Cygwin.
- **Responder em pt-BR.** Comentários de código seguem a convenção do repositório (predominantemente pt-BR).
