---
inclusion: fileMatch
fileMatchPattern: ['supabase/migrations/**', 'src/modules/**/queries.ts', 'src/modules/**/actions.ts', 'scripts/ingest/**']
---

# Banco de dados, RLS e ingestão

Supabase Postgres. SQL em `supabase/migrations/`, **idempotente** e **aplicado manualmente** pelo usuário no SQL Editor (nesta ordem). Validação local pode usar PGlite num diretório temporário.

## Migrations (`20261104000001` a `20261223000031`)

1. `core_workspaces` — `profiles`, `workspaces`, `workspace_members` (papéis), RLS e helpers `is_workspace_member(uuid)` e `has_workspace_role(uuid, text[])`.
2. `catalog` — `catalog_sources`; `catalog_entries` (`kind`: `rest_new|rest_old|soap|sdk`); `catalog_parameters`. Índices: `kind`, `tags` (GIN), `name` (trigram).
3. `knowledge_base` — `kb_documents`, `kb_chunks` (coluna `embedding vector(1024)` **reservada, hoje não usada**).
4. `workspace_data` — `fluig_environments`, `collections`, `saved_requests`, `request_history`, `soap_wsdls`, `soap_operations`, `diagnostics`, `ai_conversations`, `ai_messages`.
5. `parameter_argument_location` — posição/argumentos de métodos SOAP/SDK.
6. `kb_fulltext_search` — função `search_kb_chunks(text, int)` (tsvector `'portuguese'`); `execute` só para `authenticated`.
7. `catalog_topics` — coluna `catalog_entries.topics text[]` + índice GIN + índice em `http_method`.
8. `monitoring_snapshots` — coletas do Monitoramento (só números agregados).
9. `notifications` — avisos do sino (deduplicação de 24 h).
10. `monitoring_cron` — pg_cron chama `/api/cron/monitoring` e a limpeza diária (histórico 30 dias, avisos 90 dias).
11. `catalog_translations` — textos traduzidos do catálogo (`--source=translate`).
12. `monitoring_timeline` — colunas da linha do tempo.
13. `monitoring_interval_weekly` — coleta a cada 15 min (`7,22,37,52 * * * *`), intervalo por ambiente e resumo semanal (segunda 08:00 BRT).
14. `portal_credentials` — acesso ao portal separado da autenticação da API.
15. `security_advisors` — ajustes dos avisos de segurança do Supabase.
16. `rate_limit_audit` — `private.rate_limits` e `audit_events` (+ limpeza).
17. `platform_access` — `private.platform_staff` (equipe com acesso a `/interno`).
18. `monitoring_jvm_cluster` — JVM inteira e nó do cluster por coleta.
19. `widget_tokens` — tokens `hbw_` do widget do Fluig (só o hash).
20. `kb_search_performance` — `kb_lexeme_stats` e ajustes da busca.
21. `monitoring_jvm_started_at` — horário em que o Fluig subiu (reinícios na linha do tempo).
22. `monitoring_interval_default_15` — intervalo padrão de 15 min.
23. `ai_feedback` — avaliações 👍/👎 e fila de revisão (RLS: quem avalia grava; a equipe revisa).
24. `ai_feedback_auto_meta` — origem automática (lacunas) e versão da configuração de cada resposta.
25. `workspace_teams` — `workspaces.kind` (`time|cliente|pessoal`) e `archived_at`; `private.is_totvs_email` e novo `handle_new_user` (sem workspace pessoal para e-mail TOTVS, convite por e-mail ou cadastro com `invite` nos metadados); `workspace_invites` (só hash do token; RLS sem policies, só service role); FKs de `monitoring_snapshots`/`notifications` com `ON UPDATE CASCADE` e `move_environment(env, target)` (só service_role).
26. `transfer_member_data` — FKs compostas (`saved_requests`, `request_history`, `soap_operations`, `ai_messages`) com `ON UPDATE CASCADE`; `transfer_member(user, from, to, role, with_environments)` (só service_role) move a participação e os dados da pessoa numa transação (conversas, histórico, diagnósticos, avaliações, coleções, WSDLs e, opcional, os ambientes que ela criou). Vínculos de outras pessoas com ambientes que saem ficam na origem sem o `environment_id`; nada é apagado.
27. `support_cases` — casos resolvidos do Zendesk/Jira (`support_cases`, `support_case_signals` com a assinatura normalizada do log, `support_case_refs` com o número do ticket). Casos e sinais: leitura para `authenticated`; refs: só `private.can_see_case_refs()` (staff ou membro de workspace `kind = 'time'`). Gravação só pela importação (service role). Módulo puro em `src/modules/cases/`.
28. `monitoring_interval_short` — intervalo da coleta aceita 3, 5, 15 (padrão), 30 e 60 min; o pg_cron `fis-monitoring-collect` passa a rodar a cada minuto (o app decide por ambiente se está devido).
29. `environment_kind` — `fluig_environments.environment_kind` (`cliente` | `teste`, padrão `teste`), grant de select/update por coluna; já marca os ambientes de clientes do TOTVS - SUPORTE PADRÃO pelo endereço.
30. `support_cases_jira` — `support_cases.origin` (`ticket|apoio|manutencao|melhoria|outro`) e `fixed_in` (versões corrigidas, do Jira); `support_case_refs.system` aceita `jira` e guarda `zendesk_ids`. Leitura do BigQuery da LYNN Data: `npm run casos -- descobrir` (`scripts/cases/`, só SELECT, teto de bytes; GSA em `CASES_GSA_KEY_FILE`).
31. `kb_lexeme_stats_where` — corrige `refresh_kb_lexeme_stats` (`DELETE ... where true`): chamada pela API, a versão da 0020 falhava por causa do pg_safeupdate e a estatística de palavras não acompanhava as importações.

Aplicadas pelo usuário até a 30 (a 0031 só troca uma função; não dá para confirmar pela API REST). Para conferir se uma migration de tabela/coluna foi aplicada, consulte pela REST com a service role: `PGRST205` = tabela não existe, `42703` = coluna não existe.

Nomes que confundem: a tradução do catálogo **não** tem tabela própria (colunas `translation_hash` e textos traduzidos em `catalog_entries`/`catalog_parameters`); a revisão de `ai_feedback` usa a coluna `status` (`novo|revisado|virou_teste|descartado`); `platform_staff` fica no schema `private` (não aparece na REST).

## Regras de RLS e gravação

- **Tudo isolado por workspace.** Leituras usam `is_workspace_member`; escritas usam `has_workspace_role(..., WRITE_ROLES)`.
- **`request_history` e `diagnostics` são append-only:** `UPDATE` revogado; `DELETE` só do próprio `user_id`. A tela de Histórico depende disso (excluir só os próprios registros).
- **`fluig_environments` tem grants por coluna:** o navegador **não** lê `encrypted_credentials`. **Nunca** `select("*")` nessa tabela com o cliente do usuário — liste as colunas (já causou bug no Dashboard). Para ler/gravar credenciais, use o **admin client** no servidor.
- `catalog_entries.path` guarda, para **soap/sdk**, a **assinatura** do método (contém nomes de parâmetros como `companyId`) — por isso a classificação de assunto ignora `path` nesses tipos (ver `catalog/topics.ts`).

## Degradar quando falta migration

O usuário aplica migrations manualmente, então **não assuma que a coluna existe**. Padrão (usado em `topics`): tente `select` da coluna; no erro de coluna inexistente (Postgres `42703` / PostgREST), esconda o recurso em vez de quebrar a página.

## Busca

Busca **híbrida**: full-text por palavras-chave no Supabase (`search_kb_chunks`, tsvector português) + busca semântica opcional na base do LYNN (`LYNN_KB_ID`), com vagas reservadas para cada lado e citações preservadas. Não há embeddings no Postgres (a coluna `embedding` e `match_kb_chunks` seguem reservados).

**Índice de citações do log** (`support/log-citations-server.ts`): lê do banco os trechos que citam mensagens de log (com prefixo `ERROR [categoria]`, `Caused by:`, exceção com texto ou mensagem citada após "mensagem/erro"), monta o índice em memória e guarda em cache por horas (`cacheTag` `kb-log-citations`). Filtros de catálogo/histórico usam `ILIKE` (case-insensitive), AND de termos, `.contains` para tags/topics.

## Ingestão (`scripts/ingest/`)

Roda na máquina do admin, com service role (`getAdminClient`). Nunca imprime a chave.

```bash
npm run ingest -- --source=rest-new|rest-old|sdk|tdn|central|fluig-skills|help|kcs|translate|lynn-kb|topics|all [--dry-run] [--limit=N] [--dir=documentos]
```

- `rest-new` — Swagger de api.fluig.com/latest.
- `rest-old` — HTML de api.fluig.com/old. **Caminhos precisam do prefixo `/api/public`** ao chamar.
- `sdk` — Javadoc do SDK.
- `tdn` — páginas do TDN salvas **à mão** em `documentos/` (gitignored). O TDN bloqueia automação via Cloudflare — **não contornar**; o import lê os HTML locais (`tdn-local.ts`).
- `central` — artigos públicos do Fluig na Central de Atendimento TOTVS (~760).
- `fluig-skills` — Fluig Agent Skills (TOTVS, GitHub, licença MIT): regras de desenvolvimento usadas também em problemas conhecidos.
- `help` — reingere o guia da Ajuda (`help/content.ts`) na base do assistente.
- `kcs` — artigos públicos e publicados do Fluig na base KCS (LYNN Data/BigQuery, `CASES_GSA_KEY_FILE`) que ainda faltam na base (fonte "KCS - …", chave `kcs-<id>`). Só leitura; lê ~5 GB por execução. Artigos restritos (segmento de usuário) não entram. `all` só inclui se a chave GSA estiver configurada.
- `translate` — traduz resumos e descrições do catálogo para português (só o que é novo ou mudou).
- `lynn-kb` — sincroniza a base semântica no LYNN (incremental; treina, publica e define a versão principal). Exige `LYNN_KB_ADMIN_KEY` e as `LYNN_KB_*`.
- `topics` — recalcula `catalog_entries.topics` para as entradas já gravadas (rodar após mudar as regras ou aplicar a migration 7).
- **Idempotente** (upsert por chave). Em TLS corporativo já usa `--use-system-ca`.
