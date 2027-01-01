---
inclusion: manual
---

# Módulos (telas) — referência

As telas da área logada. Puxe este arquivo com `#modules` quando for mexer numa tela específica. Cada módulo segue o padrão `queries.ts` / `actions.ts` / `schemas.ts` / `components/` (ver `app-overview.md`). Para o comportamento visto pelo usuário, o manual é `docs/funcionalidades.md`.

## Início (`/dashboard`)

Resumo e lista: avisos pendentes, painel **Saúde dos ambientes** (última coleta de cada ambiente com acesso ao portal nos últimos 7 dias, do pior para o melhor, 8 linhas + "Ver todos"), atalhos e execuções recentes. Contagens com `head: true` e colunas explícitas (nunca `select("*")` em `fluig_environments`).

## Catálogo (`/catalogo`, `/catalogo/[id]`)

- Busca **ao digitar**, case-insensitive, vários termos (AND) via `ILIKE`, nos textos originais e traduzidos. Filtros: tipo (`kind`), método HTTP, **assunto** e grupo (`tags`); registros por página salvos.
- **Assunto** = classificação do **próprio app** (`catalog/topics.ts`), **não** da doc oficial. Em soap/sdk ignora `path` (é assinatura). Depende da migration 7 → degrada se faltar.
- Detalhe em duas colunas (`catalog/components/entry-tabs.tsx`): esquerda com **Código** (antes) e **Testar** (só REST) e a documentação; direita recolhível com **Assistente** (sugestões da própria API) e **Diagnosticar**. Erro no Testar abre o Diagnóstico com o resumo preenchido.
- Hooks compartilhados com as telas completas: `tester/use-execute.ts`, `assistant/use-chat.ts`, `diagnostics/use-diagnose.ts`.

## Ferramentas avançadas (Ctrl+K e seção recolhível do menu)

- **Aba Código do catálogo (antigo Construtor; `/construtor` redireciona)** — exemplos cURL/JS/Java/JSON/XML-SOAP só com o que a doc informa (`builder/generators/`, `BuilderPanel` em `entry-tabs.tsx`). "Testar com estes valores" passa um `TestSeed` (`builder/tester-link.ts`) para o `InlineTester`. `buildTesterHref` pré-preenche a Chamada livre por query string.
- **Chamada livre (`/catalogo/chamada`; `/tester` redireciona)** — o mesmo `InlineTester` da aba Testar sem `entry` (método e caminho livres, `prefill` do Histórico). Sem coleções nem barra de histórico (a tabela `saved_requests` continua, sem tela). Abre pelo botão ao lado da busca do catálogo e pelo "Chamar este caminho" quando a busca começa com `/`. Execução: REST contra o ambiente (`tester/execute.ts`: ambiente → URL na base → SSRF → auth → executa → histórico mascarado). Multipart com arquivo até 3 MB. `{param}` não resolvido bloqueia; obrigatório vazio avisa.
- **Testar SOAP (aba Testar; `/soap` e `/catalogo/soap` redirecionam para `/catalogo?kind=soap`)** — `InlineSoapTester` importa o WSDL quando falta (`inline-wsdl-import.tsx`) e mostra a estrutura (`param-tree.tsx`). Não há tela de lista de WSDLs: reimportar com o mesmo nome substitui. WSDL por arquivo ou do ambiente (`soap/wsdl-parser.ts`, rpc e document/wrapped), envelope com `{{ENV_USERNAME}}`/`{{ENV_PASSWORD}}` trocados no servidor, guarda de escrita por nome da operação (`soap/guard.ts`).
- **Diagnóstico (`/diagnostico`)** — erro colado ou execução do histórico; `diagnostics/redact.ts` oculta segredos **antes** do LYNN e de gravar.

## Assistente IA (`/assistente`)

- RAG sobre a doc oficial (`assistant/retrieve.ts`): full-text (`search_kb_chunks`) + identificadores citados + glossário pt→en + busca semântica no LYNN (opcional, vagas reservadas). Sem fonte relevante → não chama o modelo. Cita `[n]`, conteúdo recuperado é dado (anti-injeção).
- Histórico de conversas paginado (100 por vez, carrega ao rolar, busca no título pelo servidor, agrupado por Hoje/Ontem/7 dias/mês); conversa antiga abre pelo id (`?c=`). **Copiar** tira as citações `[n]` (`assistant/copy-text.ts`).
- Cada resposta tem 👍/👎 (`feedback`); resposta "a documentação não informa" vira lacuna automática (`feedback/gaps.ts` + `auto.ts`).

## Análises (`/analise`, abas na URL `?aba=`)

Tudo de log e configuração roda **no navegador**. Código em `src/modules/support/`.

- **Logs** — `stream-reader.ts` / `parallel-analysis.ts` (Web Workers, `log-worker.ts`): parser (`log-parser.ts`, aceita linha só com hora e deduz a data), agregação e assinaturas (`log-analysis.ts`, URLs viram `<url>`), retenção de amostras (`retention.ts`), problemas conhecidos (`known-issues.ts`: `pattern`, `exclude`, `levels`, `hint`, `reference`, `checks`), operações lentas (`slow-ops.ts`, JSChronos), citações da documentação (`log-citations*.ts`: linhas com prefixo de log e mensagens citadas soltas), que entram no cartão Problemas conhecidos como "Documentado" quando nenhuma regra cobre (`documented-messages.ts`; não há mais cartão separado). Configurações: cartões em acordeão (`CollapsiblePanel`) com Expandir todos na validação e na comparação por assunto. UI em `components/log-results.tsx` e `components/log/*` (leitura rápida, acordeões, explorador, ambiente). Análise salva em IndexedDB por usuário (`persistence.ts`). Baixar do ambiente: `/api/logs/server`.
- **Chat do log** — `components/log-chat-panel.tsx` + `support/chat/*` + `/api/support/chat`: antes de perguntar ao LYNN, o navegador procura no arquivo inteiro os números e trechos da pergunta (e sinais de queda), monta o rastro da thread e envia só o resumo + essas seções (até 43,5 mil caracteres). Respostas citam `[L123]`. Detalhes e onde estender: `log-assistant.md`.
- **Configurações** — `config-parser.ts` (standalone.xml, domain.xml, host.xml, standalone.conf e .conf.bat; resolve `${env.X:padrão}`; senhas mascaradas), `config-validation.ts` (regras por arquivo e `validateConfigSet` entre arquivos; categorias, atual × recomendado, artigo), `config-diff.ts` (comparação por assunto e linha a linha) e `config-format.ts`. UI: `config-validator.tsx` e `config-compare.tsx`. Mapa das regras: `docs/cenarios-configuracao.md`.
- **Diagnóstico** — `support-diagnosis.tsx`: placar (log, configuração, correlações), `correlation.ts` e o relatório técnico (`report.ts`, cartões no padrão do Resumo do monitoramento).
- **DevTools** — duas visões: Solicitação e Datasets (`?ver=datasets&ds=`; lista de todos os datasets por origem e, no escolhido, as seções Raio-X e Consultar em `components/datasets-view.tsx`; código dos customizados por `GET /dataset/api/v2/datasets?type=CUSTOM&expand=datasetImpl`, análise por regra em `inspector/dataset-scan.ts`, explicação com IA sob demanda), só GET com a sessão do portal (`inspector/`). O antigo `/inspetor` redireciona.

## Monitoramento (`/monitoramento`)

- Coleta só leitura com a **sessão do portal** (`monitoring/fetch.ts`): statistics/report, monitors, licenças, healthCheck. `analysis.ts` gera o snapshot e os alertas (`alert-rules.ts`).
- Abas (`tabs.ts`): Visão geral, Linha do tempo (gráficos com pico, comparação entre nós do cluster, reinícios, idade da leitura), Recursos, Banco e pools, Licenças, Artefatos, Resumo (técnico/cliente, `customer-report.ts`).
- Agendamento: pg_cron chama `/api/cron/monitoring` a cada 15 min; cada ambiente tem intervalo 15/30/60 min (`schedule.ts`, padrão 15, no cadastro do ambiente). Avisos no sino e no Google Chat (`notify.ts`), resumo semanal (`weekly-report.ts`).

## Histórico (`/historico`)

Execuções REST/SOAP do workspace (25/página), busca + filtros, detalhe mascarado, **Abrir no catálogo** (Chamada livre pré-preenchida, `history/reopen.ts`), Diagnosticar, Excluir (só as próprias; RLS append-only).

## Conta e administração

- **Ambientes (`/ambientes`)** — cadastro, credenciais (owner/admin; cifradas via admin client), acesso ao portal, Ativo/Inativo, intervalo de coleta. Tipos de auth em `environments/constants.ts` (`none`, `basic`, `bearer`, `header`, `oauth1`).
- **Workspaces (`/clientes`)** — workspaces (`kind`: time/cliente/pessoal; arquivados somem para quem não é staff), membros e **links de convite** (`workspaces/`: `invite-token.ts` puro com hash/domínio/estado, `invites.ts` leitura com service role, `actions.ts` com `createInvite`/`revokeInvite`/`acceptInvite`/`selectWorkspace`). Link público em `/convite/[token]` (em `PUBLIC_PATHS`): logado aceita por POST; sem conta, login/cadastro voltam ao link (cadastro leva `invite` nos metadados e não cria workspace pessoal).
- **Workspace ativo** — `lib/workspace.ts`: cookie `fis-ws` validado contra as participações, ignorando arquivados (`pickActiveWorkspace` em `workspaces/active.ts`); senão o mais antigo. `selectEnvironment` grava o workspace do ambiente; o menu da conta troca o workspace. Sem nenhum workspace, o layout mostra `NoWorkspaceNotice`.
- **Perfil (`/conta`)** — dados do usuário e avatar (`profile/`).
- **Widget do Fluig** — tokens `hbw_` (`widget-api/`, painel em Ambientes), rotas `/api/widget/v1/*` (`assistant`, `log-chat` do widget clássico, `support-chat` do widget React, `log-citations`, `solutions`, `monitoring`, `monitoring-full`, `dataset-explain`). Pacotes: `npm run build:fluig-widget` (clássico `hubble_painel`) e `npm run build:fluig-widgets` (React `hubble_app`, `hubble_monitor`, `hubble_datasets`). Guia de instalação: `fluig/README.md`.

## Área interna (`/interno`, só equipe da plataforma)

- **Visão do staff em Workspaces (`/clientes`, abas Workspaces e `?visao=pessoas`; `/interno/usuarios` só redireciona)** — Editar workspace e transferir membro (`staff-inline.tsx`), mover ambientes (`staffWorkspaceEnvironments` + `MoveEnvironmentForm`) e lista de pessoas (`StaffPeople`). `workspaces/staff-queries.ts` (service role após `getPlatformRole()`) e `staff-actions.ts`: `transferMember` (adicionar = upsert; mover = rpc `transfer_member` da 0026, leva os dados da pessoa e opcionalmente os ambientes que ela criou; sem a 0026 recusa em vez de mover sem os dados), `moveEnvironment` (rpc `move_environment`, só service_role) `updateWorkspaceKind` (nome, tipo, arquivar; sem a 0025 só renomeia) e `deleteWorkspace` (staff, nome digitado; recusa se sobrou qualquer linha nas tabelas de `LEFTOVER_TABLES` em `staff-view.ts`; auditoria `workspace.delete` no workspace ativo de quem exclui). Auditoria `member.transfer`, `environment.move`, `workspace.update`.

- **Avaliações (`/interno/avaliacoes`)** — fila de 👍/👎 e lacunas (`feedback/`): filtros por superfície, motivo, origem e status; revisão (Revisado, Virou caso de teste, Descartado) com anotação; exportação CSV dos casos de teste; métricas por superfície e motivo; versão da configuração de cada resposta (`config-version.ts`). `npm run avaliar` usa os casos de teste.
- **Base de conhecimento (`/interno/base-conhecimento`)** — visualizador dos documentos e trechos ingeridos (`kb-viewer/`).

## Ajuda (`/ajuda`)

Guia em `help/content.ts`, agrupado (Começando, Módulos, Segurança e limites, Referência, Administração). Também **ingerido na base do assistente** (`--source=help`): ao mudar o conteúdo, reingerir. Usa `‵` como placeholder de crase no `content.ts`.
