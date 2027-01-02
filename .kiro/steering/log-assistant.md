---
inclusion: fileMatch
fileMatchPattern: ['src/modules/support/chat/**', 'src/modules/assistant/**', 'src/modules/support/known-issues.ts', 'src/modules/support/log-citations*.ts', 'src/modules/support/evidence.ts']
---

# Assistente do log e busca na documentação

Como uma pergunta no chat do log vira resposta, e onde mexer para a resposta melhorar **sem mapear cenário por cenário**.

## Caminho da pergunta

**No navegador** (`support/chat/use-log-chat.ts`, o arquivo nunca sai daqui):
1. Termos procurados no arquivo inteiro, numa leitura só:
   - `requestIdsIn`: números de solicitação, documento, ficha.
   - `crashSignalTexts`: sinais de queda que o assistente procura sem o analista pedir. Hoje só `OutOfMemoryError`, quando a pergunta fala de subir, reiniciar, queda, lentidão ou memória, ou quando a análise achou reinícios ou falta de memória.
   - `searchPhrasesIn` / `identifiersIn`: trechos entre aspas, pedaços que parecem texto de log, nomes de classe, dataset, e-mail e login.
2. Busca: `runFullSearch` (Web Workers, teto de 30 s) quando o arquivo analisado está aberto. Sem o arquivo, `searchRetained` olha só os erros e avisos guardados.
3. Rastro (`request-trace.ts`): para até 2 termos achados, lê do arquivo a execução inteira na thread (todos os níveis), com a última `Caused by` e as linhas `← script`.
4. `buildLogChatContext` (`context.ts`): resumo da análise (`evidence.ts`, 15 mil caracteres, ou 11 mil com rastro) + rastros (16 mil) + seções "Busca no log por" (16 mil, ou 8 mil com rastro) + eventos relacionados (9 mil, ou 5 mil). Teto total: 43,5 mil caracteres; o schema aceita 44 mil.

**No servidor** (`support/chat/handler.ts` → `runLogChat`, usado também pelo widget):
1. `redactSecrets` na pergunta, no contexto e no histórico, antes de qualquer uso.
2. `retrieveSources(pergunta + logRetrievalHint(contexto), pergunta anterior, { detectedIssues: detectedIssuesIn(contexto) })`.
3. LYNN com `LOG_CHAT_SYSTEM_PROMPT` (`prompt.ts`) → `markCitedSources`.

**Busca na documentação** (`assistant/retrieve.ts`, a mesma do Assistente IA):
- `withDetectedIssues(logEvidenceOf(pergunta), regras detectadas)`. Cada regra traz o documento "Regra do Hubble" (`ruleDocument`), o artigo de `reference` e a busca `kbQuery`. Mensagens de log coladas na pergunta trazem os artigos que citam a mesma mensagem (índice `log-citations`).
- Identificadores → entradas do catálogo; glossário pt→en (`glossary.ts`); full-text `search_kb_chunks`; busca semântica no LYNN em paralelo; `REFERENCE_TRIGGERS` (injeta um artigo pelo título quando a pergunta casa um tema).
- `mergeSources` (vagas para palavra-chave e semântica) → `expandAdjacent` (trechos vizinhos; artigo pequeno vai inteiro).
- **Casos resolvidos** (`relatedCases`, até 3, DEPOIS da documentação oficial, tipo `caso`): tickets do Zendesk já extraídos em `support_cases`. Primeiro pela assinatura do erro (`matchCasesBySignals`: log colado na pergunta e, no chat do log, o próprio contexto via `caseText`), depois por palavras (`searchCasesByText`). Índice em memória com cache (`cases/case-index-server.ts`, tag `support-cases`). Os prompts mandam citar com "(Orientação do time de suporte Fluig.)" e preferir o oficial quando divergir. Análise do log: cartão **Casos resolvidos parecidos** (o número do ticket só volta pela RLS de `support_case_refs`).
- **Especificidade dos casos** (`cases/signal-match.ts`, `rankCasesByMatchedSignals`, vale para todos os caminhos): o que liga é o **trecho em comum** entre o log e a assinatura (`SignalMatch.start/length`: a assinatura inteira se ela está dentro da mensagem; a mensagem se é ela que está dentro da assinatura). O trecho precisa: ter `MIN_SIGNAL_LETTERS` (20) letras descritivas (`substantiveLetters`); ser central no caso (`isCentralSignal`: metade das palavras, ou 3, no título/problema/causa); não ser ruído (`isNoiseTrecho`: se 3+ tickets o contêm, 60% precisam tratar dele; ex.: "response already commited", 10 tickets e 2 sobre ele); e não ligar `MAX_CASES_PER_TRECHO` (5) casos ou mais (sintoma genérico, ex.: "Ops, algo deu errado!"). Problema recorrente ("arquivo principal não encontrado", 25 tickets, 92% sobre ele) continua ligando. Títulos quase iguais contam uma vez. Assinaturas gravadas passam por `cleanStoredNorm` (restos de HTML) na leitura. Medido: server-400.log (200-QA) de 11 casos para 4 acertos; app1-server.log (2,3 GB) de 17 por avisos genéricos para 7.
- **Cobertura completa no navegador:** `/api/support/case-signals` entrega as assinaturas distintas (`distinctSignalNorms`); `similar-cases-client.ts` (`matchedCaseSignals`, `createSignalMatcher` com palavras-âncora) compara TODOS os padrões do log, pela amostra e pelas `causes` (linhas `Caused by:` de cada padrão, guardadas pelo agregador em `ErrorGroup.causes`); só as assinaturas que casaram vão a `/api/support/cases`. Nenhum texto do log sai do navegador. Tempo: o índice (`loadCaseSignalIndex`, só `support_case_signals`, ~0,7 s frio) é pedido no INÍCIO da análise e do download (`fetchCaseSignals` em `log-analyzer.tsx`); a rota usa `after()` para já carregar `loadSupportCases` (~6 s frio) enquanto o navegador lê o arquivo. Os artigos oficiais (`matchGroupsToCitations`) também casam pelas `causes`.

## Como mapear regras novas (processo, não log a log)

1. **Medir:** `npm run regras -- --dir=<pasta com logs reais>` (vários `--dir`; lê `.log` e `.gz`). Usa o mesmo critério do app (regras com as linhas `Caused by:` via `groupText` + artigos que citam a mensagem) e gera `scripts/cases/saida/mapa-regras.md` (fora do git): cobertura por log, padrões sem regra por volume e por quantidade de logs. Não rode junto com uma ingestão (o índice de citações sai incompleto).
2. **Fundamentar:** para cada padrão, procure a frase LITERAL em `kb_chunks` (`ilike`), não por palavras-chave (a busca por palavras traz artigo fora do assunto). Com artigo oficial: `reference` + o que ele diz. Sem artigo: o hint descreve só o fato que a mensagem informa e os passos de investigação; nada de causa inventada.
3. **Escrever e testar:** regra em `known-issues.ts` + mensagem real em `tests/known-issues-mapped.test.ts` (cada amostra cai em UMA regra). Use `exclude` para não repetir o que uma regra mais específica já cobre.
4. **Medir de novo** e comparar a cobertura por log (nenhum log pode piorar).

Medido em jan/2027 com 33 logs reais: de 13% para 97% dos erros reconhecidos (sem o log dominado por avisos de PDF, a maioria dos logs foi de 10–50% para 75–100%). Sem regra ficam sobretudo `NullPointerException` genérico e erros internos sem explicação oficial.

## Como estender (do mais genérico ao mais específico)

Cenário novo **não** pede código novo na maioria das vezes. Use, nesta ordem:

1. **Regra em `known-issues.ts`** com `pattern`, `hint`, `checks`, `reference` (artigo oficial) e `kbQuery`. Uma regra só já aparece no cartão de problemas conhecidos, no relatório, na busca do chat do log (pelas regras detectadas) e no Assistente IA (quando o log é colado). É o caminho padrão para qualquer erro com assinatura no log.
2. **Índice de citações** (`log-citations*.ts`): artigo da base que cita a mensagem de log literal já é ligado sozinho, sem regra. Se um artigo não aparece, confira se o trecho dele tem a linha de log com o prefixo (`ERROR [categoria]`, `Caused by:`).
3. **Sinal de queda no navegador** (`crashSignalTexts`): só para sinais que o assistente deve procurar sem o analista pedir. Cada termo custa uma passada na busca (mesma leitura, mais comparação).
4. **`REFERENCE_TRIGGERS` / `scenarios.ts`**: só para situações **descritas pelo usuário** que não deixam assinatura no log. Exemplo: "configurei HTTPS e não sobe", quando o log mostra "up and running". É o último recurso, porque depende de texto da pergunta.

Regras do prompt que valem para qualquer cenário (não trocar sem motivo):
- Procurar no log é trabalho do assistente. Ele nunca manda o analista "abrir o server.log e procurar"; se algo não foi buscado, convida a pedir o termo.
- Nunca comenta detalhes internos do contexto ("trecho cortado", "contexto incompleto"). Diz só o que não foi possível confirmar.
- "Não sobe" com "up and running" no último reinício → problema de acesso (HTTPS, porta, proxy, firewall).

## Limites conhecidos

- O resumo da análise lista as regras detectadas, mas não traz as linhas delas. A linha só entra no contexto se a busca no arquivo a achar.
- A busca no arquivo depende do arquivo analisado estar aberto na aba (mesmo tamanho em bytes). Análise reaberta do IndexedDB, sem o arquivo, cai nos eventos guardados.
- Resposta vazia do LYNN (`LynnError "empty"`) costuma ser o filtro de conteúdo do provedor (ex.: código com `Runtime.exec`, `cmd.exe`). O Hubble não tem como contornar; a mensagem ao usuário sugere reformular.

## Como validar uma mudança aqui

- Testes puros: `tests/support-chat.test.ts`, `tests/request-trace.test.ts`, `tests/log-chat-request.test.ts`.
- Busca real, sem chamar o LYNN para responder: script `.tl-*.mts` com `createClient(URL, SERVICE_ROLE)` e `retrieveSources(...)`, rodado com `node.exe --use-system-ca --env-file=.env --conditions=react-server --import tsx`. Confira se o artigo esperado vem entre as fontes. Apague o script depois.
- Fim a fim: `npm run avaliar` refaz as perguntas dos casos de teste (avaliações marcadas "Virou caso de teste").

## LYNN: o que a documentação oferece e o Fluig Hubble ainda não usa

Resumo priorizado em `docs/analise-lynn-carol-zendesk.md`. Fatos que afetam o código:
- Erro do LYNN vem em JSON com `code` de 8 dígitos (`CC-D-S-EUI`) e `message`; `61410221` = timeout de 780 s da execução síncrona.
- A resposta do `run` traz `data.trace_id`, `data.session_id` e `data.version`; avaliação vai ao Monitor por `POST /api/agents/projects/{p}/agents/trace/{trace_id}/score`.
- Proxy (`https://proxy.lynn.totvs.ai`, compatível com OpenAI, `Authorization: Bearer <chave de modelos>`) dá chat com streaming, embeddings (`/v1/embeddings`) e lista de modelos (`/v2/model/info`). A chave do Proxy é outra, não a do agente.
- Jobs assíncronos: `POST …/agents/{id}/jobs` (trace em UUIDv7) e `GET /api/flows/jobs/{trace_id}`; timeout de 10 min.
