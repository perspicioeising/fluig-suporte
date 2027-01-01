# LYNN, LYNN Data (Carol) e Zendesk: situação e próximos passos

Análise de 23/12/2026 sobre a documentação salva do LYNN (62 páginas) e da Carol / LYNN Data (35 páginas), comparada com o código do Fluig Hubble.

## 1. Como o Fluig Hubble usa o LYNN hoje

| Uso | Onde | Como |
|---|---|---|
| Respostas de IA (Assistente, Diagnóstico, chat do log, Raio-X de datasets, widget) | `assistant/lynn.ts` → `lynn-core.ts` | `POST /api/agents/projects/{p}/agents/{id}/run` com `x-dta-api-key`. O prompt, o histórico e a pergunta vão juntos no `content` (`buildLynnContent`). Sem sessão do LYNN, sem streaming. Timeout de 90 s, uma repetição em 502/503/504 e limite local de 18 chamadas/min. |
| Busca semântica | `lynn-kb-core.ts` | `POST /api/kb/.../search` com `top_k`. Reforço da busca do Postgres, com 8 s de prazo. |
| Cópia da base no LYNN | `scripts/ingest/lynn-kb.ts` | Envia cada documento como `hubble-<id>.md`, depois treina, publica e define a versão principal. |
| Tradução do catálogo, juiz da avaliação, amostra de casos | scripts | O mesmo `runLynnAgent`, com `fetch` do Node. |

Funciona, mas usa pouco do que a plataforma oferece. As oportunidades abaixo estão ordenadas por ganho e esforço.

## 2. Correções (baixo esforço)

1. **Ler o erro estruturado do LYNN.**
   - Toda falha do LYNN vem em JSON com `code` de 8 dígitos, `message` e `details` (página "Sistema de Tratamento de Erros"). Hoje o Fluig Hubble só olha o status HTTP.
   - Ler o `code` dá mensagens certas e logs rastreáveis. Códigos úteis:
     - `61410221`: timeout de 780 s.
     - `16100009`: escopo insuficiente na chave.
     - `24100027`: agente não exposto.
     - `24200028`: Builder desabilitado.
     - `92100108`: parâmetro obrigatório ausente.
     - `40210263`: a base de conhecimento sem versão principal.
   - Gravar o `code` no log do servidor junto do `trace_id`, que é o que o suporte do LYNN pede.
2. **Resposta vazia.** Colocar um **Catch Node** no fluxo do agente no LYNN Builder, para que uma falha interna (filtro de conteúdo, erro de tool) volte como texto e não como `content` vazio. A mensagem do Fluig Hubble para resposta vazia já foi ajustada.
3. **Mensagem de budget esgotado.** O administrador da tenant agora altera o limite em **Chaves de Modelos › Editar limite da tenant**, sem chamado. Vale atualizar o texto de `friendlyAiError`.
4. **Trace e versão.** A resposta do `run` traz `data.trace_id`, `data.session_id` e `data.version`. Guardar o `trace_id` e a `version` junto da resposta permite achar a execução no Monitor e saber qual versão do agente respondeu. Hoje só o commit e a assinatura do prompt entram em `config-version.ts`.
5. **Identidade no Monitor.** Enviar o header `x-dta-user-identifier` com um id opaco (hash do usuário, nunca o e-mail) separa as execuções por pessoa no Monitor, sem expor dados pessoais.

## 3. Melhorias que fazem sentido

| # | Melhoria | Ganho | Esforço | Observação |
|---|---|---|---|---|
| A | **Avaliações 👍/👎 no Monitor do LYNN** (`POST /api/agents/projects/{p}/agents/trace/{trace_id}/score`) | A qualidade aparece no Langfuse por versão do agente, ao lado de tokens e custo. Dá para comparar versões de prompt. | Baixo | Precisa do item 4 (guardar o `trace_id`, com uma coluna nova e migration). |
| B | **Embeddings pelo Proxy** (`text-embedding-3-large` com `dimensions: 1024` em `proxy.lynn.totvs.ai/v1/embeddings`) preenchendo a coluna `kb_chunks.embedding`, já reservada | Busca semântica no próprio Postgres (pgvector), sem o ciclo treinar/publicar da KB do LYNN nem o prazo de 8 s. | Médio | Precisa de uma chave de modelos do Proxy (`Authorization: Bearer`), diferente da chave do agente, e de migration para `match_kb_chunks`. A KB do LYNN pode continuar como opção. |
| C | **Streaming real** (WebSocket `wss://…/api/agents/ws`, ou Proxy com `stream`) | A resposta aparece enquanto é gerada, no lugar das "etapas animadas". Perguntas longas do chat do log parecem bem mais rápidas. | Médio | Com o agente, a WebSocket precisa de um relay no servidor (a chave não pode ir ao navegador). |
| D | **Proxy direto para tarefas sem conversa** (tradução do catálogo, juiz do `npm run avaliar`, classificação de tickets) | Modelo mais barato e temperatura 0 por tarefa, saída JSON previsível e menos carga no agente principal. | Baixo | A API é compatível com OpenAI. Os modelos disponíveis são listados em `GET /v2/model/info`. |
| E | **Jobs assíncronos** para o Raio-X de datasets e diagnósticos longos (`POST …/jobs` + `GET /api/flows/jobs/{trace_id}`) | Evita o limite de tempo das funções da Vercel em execuções de 1 a 10 min. | Médio | O `x-dta-trace-id` dos jobs precisa ser UUIDv7. |
| F | **Reduzir tokens do chat do log** (técnica "Melhor consumo de tokens") | Contextos de 43 mil caracteres passam antes por um modelo econômico que resume, antes do modelo principal. | Baixo (no LYNN Builder) | Um nó Match com `len(input.content) > 25000` aciona o higienizador. É preciso medir no Trace antes e depois. |
| G | **Fallback de modelo** no nó LLM do agente | Se o modelo principal cair, outro assume, sem erro para o usuário. | Baixo (no LYNN Builder) | Configuração do agente, não do código. |
| H | **Anexos (`dta_files`)** no Assistente: print do erro ou PDF | O usuário cola o print da tela de erro do Fluig. | Médio | Passa pelo `redact` só se o conteúdo for texto. Imagem não é mascarada, então é preciso decidir a política de privacidade. |

O que **não** vale para o Fluig Hubble:
- **HITL e Tarefas.** O Fluig Hubble nunca escreve no Fluig sozinho (princípio 2), então não há ação para aprovar.
- **LYNN Widget.** O Fluig Hubble já tem chat próprio, com RAG e citações.
- **Agendamento do LYNN.** O pg_cron já cobre as rotinas.
- **Sessão do LYNN (`x-dta-session-id`).** O Fluig Hubble manda o histórico em cada chamada, de propósito: a conversa fica no banco dele, com RLS.

Decisão aberta: **levar os prompts para o LYNN (sub-agentes por tela, Classifier) ou mantê-los no código.** Hoje eles são versionados, testados e entram na assinatura de `config-version.ts`. A recomendação é mantê-los no código e usar o LYNN Builder só para modelo, fallback, Catch e redução de tokens.

## 4. LYNN Data (Carol)

O que existe na tenant **hubble** (DEVELOPMENT) da LYNN Data, pelo print: três assinaturas IDeIA, que são views de Shared Data com prefixo `shd_`:
- `shd_totvs_monitoriaqa_base_de_dados_do_zendesk`: `zendesk_gold_tickets`, `zendesk_gold_tickets_comments`, `zendesk_gold_tickets_customfields`, `zendesk_gold_org_fields` e `zendesk_gold_tickets_backlog`.
- `shd_totvs_monitoriaqa_base_de_dados_do_jira_software`, já usada por `npm run casos`.
- `shd_totvs_monitoriaqa_base_artigos_zendesk_kcs`, já usada por `--source=kcs`.

Como o Fluig Hubble acessa: por uma GSA (conta de serviço Google) só leitura, direto na API REST do BigQuery (`scripts/cases/bigquery.ts`). Cada consulta tem teto de bytes (`maximumBytesBilled`) e estimativa antes (`dryRun`). Custo de referência da calculadora: R$ 0,24 por slot-hora compartilhado.

**Problema encontrado agora:** a chave da GSA foi recusada ("Invalid JWT Signature") ao listar as tabelas do Zendesk. O painel da tenant avisa "1 GSA expiring in 3 days". É preciso gerar uma chave nova e atualizar o arquivo apontado por `CASES_GSA_KEY_FILE`.

Alternativas à GSA, segundo a documentação:
- **API SQL da Carol** (`POST api.carol.ai/sql/v1/query/v1/query` + `query_polling`), com token da Carol em vez da GSA. Vale se a GSA continuar expirando com frequência.
- **Data Subscription** (webhook com os registros novos). Serve para data models da própria tenant. Não está claro se vale para views `shd_`. Para o Fluig Hubble, uma leitura incremental por data de atualização é mais simples.

## 5. Zendesk: plano

O pipeline de casos já existe e está testado:
- `src/modules/cases/`: limpeza e anonimização, classificação dúvida × erro, extração com IA e verificação de evidência, sinais de log e agrupamento por assinatura.
- Tabelas `support_cases`, `support_case_signals` e `support_case_refs` (migration 27, hoje vazias).

Falta ligar o Zendesk a ele:
1. **Nova GSA** e `npm run casos -- descobrir --dataset=shd_totvs_monitoriaqa_base_de_dados_do_zendesk`. Só lê metadados, sem custo.
2. **Perfil**:
   - Quantos tickets são do Fluig (por campo personalizado de produto ou grupo) e de que período.
   - Como os comentários públicos e as notas internas estão separados.
   - Custo estimado com `dryRun`.
3. **Amostra de 20 casos** revisada por você, como foi feito com o Jira (`amostra-jira.md`).
4. **Carga**:
   - `support_cases` e `support_case_signals` com a assinatura normalizada do log.
   - Número do ticket só em `support_case_refs`, visível à equipe e ao time pela RLS.
   - Carga incremental pela data de atualização.
5. **Uso na análise do log:**
   - Cartão "Casos resolvidos parecidos", pela mesma assinatura de erro.
   - O resumo do caso entra no chat do log como fonte marcada "(Orientação do time de suporte Fluig.)", conforme o princípio 1.
6. **Uso no Assistente:** os casos entram como mais uma fonte da busca, com a mesma marcação, e o ticket só aparece para quem pode vê-lo.

Decisões abertas:
- Quais status e grupos de ticket contam como "resolvido".
- Se notas internas podem ser usadas.
- Quem vê o número do ticket (hoje: equipe da plataforma e workspaces do tipo time).
