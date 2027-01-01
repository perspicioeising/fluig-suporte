# Como a IA funciona no Fluig Hubble

Documento técnico: onde a IA entra, quais técnicas cada parte usa e o que acontece antes e depois de cada chamada ao modelo. Princípio que guia tudo: **o modelo explica, não adivinha**. Sempre que um fato pode ser obtido por código (regra, contagem, leitura do arquivo, análise estática), ele é obtido por código e entregue pronto ao modelo, com a fonte; o modelo organiza, explica e cita.

## Visão geral

Imagens para baixar: [visão geral (PNG)](diagramas/ia-visao-geral.png) · [SVG](diagramas/ia-visao-geral.svg) · [por tela (PNG)](diagramas/ia-por-tela.png) · [SVG](diagramas/ia-por-tela.svg).

```mermaid
flowchart TB
  subgraph OFF["Ingestão (offline, máquina do admin)"]
    SRC["Fontes oficiais<br/>api.fluig.com · Javadoc SDK · TDN<br/>Central · KCS (BigQuery) · Fluig Skills · Ajuda"]
    ING["scripts/ingest<br/>parse → trechos → upsert idempotente"]
    TRAD["Tradução do catálogo<br/>(LYNN)"]
    SRC --> ING --> TRAD
  end

  subgraph DB["Supabase (Postgres + RLS)"]
    KB[("kb_documents / kb_chunks<br/>full-text português<br/>kb_lexeme_stats")]
    CAT[("catalog_entries<br/>REST · SOAP · SDK")]
    FB[("ai_feedback<br/>avaliações · lacunas · versão")]
  end

  LKB[("Base semântica no LYNN<br/>(sync incremental)")]
  ING --> KB & CAT
  ING -- "--source=lynn-kb" --> LKB

  subgraph NAV["Navegador (o arquivo nunca sai daqui)"]
    LOG["server.log<br/>parser em Web Workers<br/>resumo · padrões · índice de linhas"]
    RULES["Regras determinísticas<br/>problemas conhecidos · lentidão<br/>configurações · correlação"]
    FS["Busca no arquivo inteiro<br/>(workers em paralelo)"]
    CTX["Montagem do contexto do log<br/>contagens · formatos · amostra · thread"]
    LOG --> RULES --> CTX
    LOG --> FS --> CTX
  end

  subgraph SRV["Servidor Next.js (rotas /api e server actions)"]
    GATE["Sessão · mesma origem · limite de uso<br/>Zod · ocultar segredos e dados pessoais"]
    RET["Recuperação híbrida<br/>full-text + identificadores + reforços<br/>+ guiada pelo log + semântica"]
    PROMPT["Prompt por tela<br/>regras de fidelidade · blocos de dados<br/>formato fixo · citações"]
    POST["Pós-processamento<br/>fontes citadas · lacuna → fila<br/>versão da configuração"]
    GATE --> RET --> PROMPT
  end

  LYNN["Agente LYNN<br/>(LLM da tenant TOTVS)"]

  CTX -- "resumo + trechos<br/>(nunca o arquivo)" --> GATE
  KB --> RET
  CAT --> RET
  LKB --> RET
  PROMPT --> LYNN --> POST
  POST --> FB
  POST --> UI["Resposta com [n] e [L123]<br/>clicáveis · 👍/👎"]
  FB -. "avaliações e casos de teste" .-> EVAL["npm run avaliar<br/>fonte esperada + juiz"]
```

## 1. Camada de modelo: LYNN

- **Onde:** `src/modules/assistant/lynn-core.ts` e `lynn.ts`. O Fluig Hubble chama um **agente próprio da tenant** pela Agents API do LYNN (foundation de IA da TOTVS): `POST /api/agents/projects/{projeto}/agents/{agente}/run`.
- **Formato:** o agente recebe um texto só. `buildLynnContent` monta blocos marcados com as instruções da tela, o histórico e a mensagem atual, então o Fluig Hubble não depende de memória de sessão no LYNN e cada resposta é reproduzível com a mesma entrada.
- **Robustez:** uma nova tentativa em falha temporária (502/503/504), prazo por chamada (até 120 s), cancelamento quando o usuário fecha, mensagens de erro sem detalhe interno, `trace_id` para rastrear no LYNN. No log do servidor só entram metadados (tempo e trace), nunca pergunta, resposta ou chave.
- **Segurança de rede:** a chamada passa pela mesma proteção contra SSRF das chamadas ao Fluig. A chave (`LYNN_API_KEY`) só existe no servidor.
- **Escala:** um limite global de 18 chamadas por minuto (a tenant inteira, `aiTenant`) e limites por usuário e por tela (assistente, diagnóstico, chat do log, raio-X de datasets, widget). Esse é hoje o principal teto de escala.

## 2. Base de conhecimento (ingestão)

- **Fontes, só oficiais:** Swagger e HTML de api.fluig.com (REST novo e antigo), Javadoc do SDK, páginas do TDN salvas à mão (o TDN bloqueia automação e isso não é contornado), artigos públicos da Central de Atendimento, artigos KCS públicos que faltavam (BigQuery da LYNN Data, só leitura), Fluig Agent Skills (TOTVS, licença MIT) e a própria Ajuda do app. Hoje: cerca de 2.600 documentos, 12.900 trechos e 1.440 entradas de catálogo.
- **Tratamento:** HTML vira texto; o texto é quebrado em trechos por seção, sem cortar blocos de código; cada trecho guarda título, URL oficial e vínculo com a entrada do catálogo. Gravação idempotente (upsert por chave): rodar de novo atualiza sem duplicar.
- **Índices:** `tsvector` em português no Postgres (`search_kb_chunks`) e estatística de palavras (`kb_lexeme_stats`) para pesar termos raros. A mesma base é sincronizada, de forma incremental, como base semântica no LYNN (`--source=lynn-kb`).
- **Catálogo:** endpoints REST, métodos SOAP e do SDK com parâmetros e assuntos; resumos e descrições traduzidos para português pelo LYNN, só o que mudou.

## 3. Recuperação (RAG híbrido)

`src/modules/assistant/retrieve.ts`, até 10 fontes por resposta:

1. **Full-text** no Postgres com a pergunta, mais um **glossário** que expande termos em português para os do produto ("conjunto de dados" → dataset).
2. **Identificadores:** nomes citados como `getFooBar`, `ECMWorkflowEngineService` ou `Service.metodo` buscam a entrada exata do catálogo.
3. **Reforço por tema:** perguntas sobre temas conhecidos puxam o artigo de referência, mesmo se a busca textual não o pôs no topo.
4. **Guiada pelo log:** quando a pergunta traz uma linha de log, entram primeiro o artigo oficial da regra reconhecida, os artigos que citam a mesma mensagem (índice de citações, em cache) e a busca só pela causa do erro.
5. **Semântica (LYNN):** os trechos achados pelo LYNN são convertidos para os documentos locais (URL e título oficiais vêm do Supabase; documento que não existe mais localmente é descartado).
6. **Expansão:** a fonte principal pode levar o artigo inteiro (janela contígua de trechos); as demais têm limite de tamanho.

Cada lado (textual e semântico) tem vagas reservadas, para um não esconder o outro, e as citações `[n]` sempre apontam para uma fonte que estava no contexto.

## 4. Engenharia de prompt (padrões aplicados)

| Técnica | Como aparece |
|---|---|
| Regras de fidelidade | "Use somente o contexto", "não invente", "diga que não há informação suficiente" (`assistant/prompt.ts`, `support/chat/prompt.ts`, `diagnostics/prompt.ts`) |
| Dados delimitados | `<documento>`, `<contexto_do_log>`, `<ticket>`, `<codigo>`, `<analise>`; o conteúdo é **dado, não instrução**; tentativa de fechar a tag é escapada (`</` → `<\/`) |
| Citação obrigatória | `[n]` para documentos, `[L123]` para linhas do log, `[L12]` para linhas de código de dataset; todas viram links |
| Formato fixo | Diagnóstico com causa provável, **confiança**, evidências e próximo passo; raio-X com seções fixas; extração em JSON com esquema |
| Exemplo no prompt | Extração de casos com um exemplo exato da saída esperada |
| Padrões conhecidos | O prompt do log lista erros inconfundíveis do Fluig (pool sem conexão, heap, porta ocupada) com o diagnóstico direto, para não hesitar quando a evidência é clara |
| Fatos antes do modelo | Contagens, tipos de mensagem, alertas e trechos já conferidos entram prontos; a IA não precisa contar nem procurar |
| Versão da configuração | Cada avaliação guarda o commit publicado, a assinatura (hash) do prompt da tela e a base do LYNN |

## 5. As telas que usam IA

```mermaid
flowchart TB
  A["Assistente<br/>(pergunta livre)"] --> R1["Recuperação híbrida"] --> M1["LYNN"] --> O1["Resposta + fontes citadas<br/>lacuna → fila de revisão"]
  D["Diagnóstico<br/>(erro + histórico da chamada)"] --> R2["Recuperação + regras"] --> M2["LYNN<br/>6 seções fixas"]
  L["Chat do log"] --> C3["Contexto montado no navegador<br/>resumo · regras · busca no arquivo inteiro"] --> R3["Recuperação guiada pelo log"] --> M3["LYNN"] --> O3["[L123] abre o evento no explorador"]
  W["Widget do Fluig<br/>(token hbw_)"] --> M4["Mesmo assistente e chat do log<br/>resposta em JSON único"]
  X["Raio-X de datasets"] --> S5["Análise estática do código<br/>(regras, sem IA)"] --> M5["LYNN sob demanda<br/>código numerado + fatos + documentação"]
  K["Casos resolvidos<br/>(Jira/Zendesk, offline)"] --> P6["Limpar · anonimizar · classificar por regra"] --> M6["LYNN: extração em JSON"] --> V6["Conferência literal da evidência<br/>escopo · confiança"]
```

- **Assistente** (`assistant/chat.ts`): pergunta livre sobre a plataforma, com histórico curto (10 turnos) e as fontes citadas marcadas na resposta.
- **Diagnóstico** (`diagnostics/analyze.ts`): recebe o erro de uma chamada REST/SOAP (e o histórico dela) e responde em seis seções fixas, com prazo maior.
- **Chat do log** (`support/chat/*`): o contexto é montado **no navegador**, a partir da análise e do arquivo, e só o resumo e os trechos vão para o servidor:
  - resumo da análise (ambiente, problemas reconhecidos, reinícios, lentidão, configurações);
  - eventos de erro mais relacionados à pergunta;
  - **busca no arquivo inteiro** pelo número de solicitação e pelos trechos de mensagem citados (workers em paralelo): total exato, por nível, por hora, **formatos de mensagem com contagem**, amostra espalhada pelo período e erros da mesma thread a até 2 minutos.
- **Widget do Fluig** (`widget-api/ai.ts`): o mesmo assistente e o mesmo chat do log, chamados pelo servidor do Fluig com token, sem gravar conversa.
- **Raio-X de datasets** (`inspector/dataset-*`): uma análise estática do JavaScript (Rhino) descreve o que o dataset consulta, devolve, filtra e grava, e aponta riscos com a linha (credencial no código, SQL concatenado, SQL recebido por filtro, conexão sem fechar, ES6, values[i] no servidor, dataset em laço...). Cada fato e cada alerta é ligado, pela URL oficial, aos artigos da base que tratam do assunto (`dataset-docs.ts`: banco externo, SQL injection, chamada de API, sincronização, offline, constraints, Rhino, desenvolvimento de datasets). A explicação com IA recebe o código numerado (sem segredos), esses fatos e **esses artigos como fontes** (seleção por regra, não busca genérica), e cita linhas e artigos.
- **Casos resolvidos** (`cases/*`, offline): tickets e issues são limpos (HTML, assinaturas, respostas citadas), anonimizados e classificados por regra (dúvida × erro); a IA extrai problema, causa, solução e escopo em JSON; o código confere se cada trecho citado existe literalmente no ticket, descarta o que não existe, rejeita caso fora do Fluig ou sem solução explícita e calcula a confiança.

## 6. O que não é IA (e reduz o trabalho do modelo)

- **Parser e agregação do log** em Web Workers (arquivos de vários GB): níveis, padrões por assinatura, linha do tempo, reinícios, índice de linhas.
- **Problemas conhecidos:** regras com expressão regular sobre o log, cada uma com o artigo oficial e passos de investigação.
- **Operações lentas, validação e comparação de configurações, correlação** entre log e configuração.
- **Busca no arquivo inteiro** em paralelo, com padrões e contagens.
- **Análise estática de datasets.**

Esses resultados aparecem na tela mesmo sem IA ("Ver análise local") e são a evidência que o modelo recebe.

## 7. Segurança e privacidade

- **Ocultação antes do modelo:** senhas, tokens, `Authorization`, cookies, JWT, credenciais em código e dados pessoais (`diagnostics/redact.ts`, `feedback/anonymize.ts`, `cases/clean.ts`, `maskCodeSecrets`).
- **O log não sai do navegador:** vão só o resumo, as contagens e uma amostra de linhas.
- **Entrada não confiável:** validação com Zod e limite de tamanho em toda rota; sessão, mesma origem e limite de uso por usuário; auditoria de acesso a dados de cliente.
- **Injeção de instruções:** o conteúdo (documento, ticket, código, log) vai delimitado e marcado como dado.

## 8. Qualidade e avaliação

- **Avaliações na tela** (👍/👎 com motivo) e **lacunas automáticas**: quando a resposta diz que a documentação não tem a informação, ela entra sozinha na fila de revisão (`/interno/avaliacoes`).
- **Versão da configuração** gravada em cada avaliação (commit, hash do prompt, base do LYNN), para comparar antes e depois.
- **Avaliação automática** (`npm run avaliar`): refaz as perguntas marcadas como caso de teste no app publicado, confere se a fonte esperada foi citada e, opcionalmente, usa a IA como juiz (certo, parcial, errado), comparando com a rodada anterior.
- **Testes** das funções puras (montagem do contexto, recuperação, regras, extração, análise de datasets, busca): mais de 500 casos.

## 9. Limites atuais e próximos passos

- **Assertividade ainda não medida em escala:** a ferramenta de avaliação existe, mas o conjunto de casos de teste é pequeno. Próximo passo: 50 a 100 perguntas reais com resposta e fonte esperadas.
- **Semântica dependente do LYNN:** a coluna de embeddings no Postgres está reservada e vazia; sem a base do LYNN a busca é só textual. Próximo passo possível: pgvector com reordenação.
- **Citações conferidas só nos casos:** no assistente e no chat do log a citação é marcada, mas não verificada contra o texto da fonte.
- **MCP e fine-tuning:** não usados. MCP serviria para expor as ferramentas do Fluig Hubble a outros agentes; fine-tuning não compensa enquanto o conhecimento muda a cada versão e a resposta precisa citar a fonte.
- **Teto de chamadas** do LYNN (18/min para a tenant) antes de abrir para muitos usuários.
