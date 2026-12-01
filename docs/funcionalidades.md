# Fluig Radar: manual de funcionalidades

Ferramenta web para suporte e desenvolvimento no **TOTVS Fluig**: consulta a documentação oficial, monta e testa integrações REST e SOAP, analisa logs e configurações, monitora ambientes e usa IA com fonte citada.

Produção: `https://fluig-suporte.vercel.app`

## Princípios

1. **Só documentação oficial.** O catálogo e a base do assistente vêm de api.fluig.com, Javadoc do SDK, TDN e Central de Atendimento. O que a documentação não diz vira marcador (`SUA_SENHA`, `{param}`) ou "informação insuficiente".
2. **O app não altera o Fluig sozinho.** Escrita (POST, PUT, PATCH, DELETE e SOAP que não seja consulta) exige liberação explícita no ambiente. O padrão é somente leitura.
3. **Segredos não chegam ao navegador.** Credenciais dos ambientes são cifradas (AES-256-GCM) e usadas só no servidor.
4. **Dados isolados por workspace** (Row Level Security no Supabase).
5. **O log não sai do navegador.** O server.log é lido localmente; só um resumo, sem segredos, vai à IA quando você pede.

## Mapa das telas

| Tela | Para que serve | Rota |
|---|---|---|
| Início | Avisos pendentes, semáforo dos ambientes, atalhos e execuções recentes | `/dashboard` |
| Catálogo | Pesquisar APIs, testar, gerar código e perguntar à IA no mesmo lugar | `/catalogo` |
| Análise | Investigar server.log e arquivos de configuração | `/analise` |
| Monitoramento | Saúde, recursos, banco, serviços e licenças de um ambiente | `/monitoramento` |
| Inspetor | Abrir uma solicitação pelo número e consultar datasets com filtros | `/inspetor` |
| Histórico | Execuções REST e SOAP do workspace | `/historico` |
| Ambientes (menu da conta) | Cadastro de ambientes e credenciais, com busca e filtros | `/ambientes` |
| Ajuda (menu da conta) | Guia de uso | `/ajuda` |
| Ferramentas avançadas | Construtor, API Tester, SOAP, Assistente e Diagnóstico completos. Ficam fora do menu e abrem pelo Ctrl+K | `/construtor`, `/tester`, `/soap`, `/assistente`, `/diagnostico` |

Navegação: menu lateral recolhido por padrão (só ícones, `Ctrl+B` expande), paleta de comandos `Ctrl+K`, tema claro e escuro.

## 1. Catálogo de APIs

- **Base:** 1.441 entradas oficiais: 273 REST novo, 572 REST antigo, 230 SOAP e 366 SDK, com 10.691 parâmetros.
- **Busca** ao digitar, sem diferenciar maiúsculas, com vários termos (todos precisam aparecer). Filtros: tipo, método HTTP, assunto e grupo.
- **Detalhe em duas colunas:**
  - Esquerda: aba Documentação, aba Testar (REST) e aba Código.
  - Direita (recolhível): aba Assistente (IA com sugestões da própria API) e aba Diagnóstico.
- Um erro na aba Testar abre o Diagnóstico com o resumo preenchido.
- "Assunto" é uma classificação do próprio app e não da documentação oficial.
- **Textos em português:** a documentação oficial do REST e do SDK é publicada quase toda em inglês. Resumos, descrições e descrições de parâmetros recebem tradução automática (marcada como "tradução automática", com opção de ver o original). A busca procura nos dois idiomas. Para gerar ou atualizar: `npm run ingest -- --source=translate` (requer a migration 20261202000011 e créditos na conta Anthropic; só traduz o que é novo ou mudou).

## 2. Testar e gerar código

**Teste embutido (REST)**
- Query, headers e corpo sempre visíveis; campos documentados vêm preenchidos (obrigatórios primeiro, com `*`).
- `{param}` não resolvido bloqueia o envio; obrigatório vazio avisa.
- Corpos aceitos: JSON, XML, texto, formulário e **multipart com arquivo** (até 3 MB; o arquivo não vai para o histórico).
- Autenticação do ambiente aplicada no servidor: Basic, Bearer, header customizado ou OAuth 1.0a.
- O histórico guarda a requisição mascarada (Authorization, cookies e tokens viram `***`).

**API Tester completo (`/tester`)**
- Coleções salvas e histórico na lateral, detalhe da resposta e atalho para Diagnóstico em erro.
- Pré-preenchível por link (ambiente, método, caminho, query, headers, corpo).

**Construtor (`/construtor`)**
- Gera exemplos em cURL, JavaScript, Java, JSON e XML/SOAP usando só o que a documentação informa.
- OAuth 1.0a embutido em JS e Java; no cURL, a assinatura fica como marcador.
- Link direto para abrir o exemplo no API Tester.

## 3. Webservices SOAP (`/soap`)

- Importa WSDL por arquivo ou direto do ambiente (`/webdesk/<Servico>?wsdl`), com schemas importados. Suporta rpc e document/wrapped, SOAP 1.1 e 1.2.
- Gera o envelope com valores de exemplo, comentários de opcional, repetição e valores permitidos.
- Usuário e senha entram como `{{ENV_USERNAME}}` e `{{ENV_PASSWORD}}`; o servidor troca pelas credenciais do ambiente (exige Basic).
- **Guarda de escrita:** só operações com nome de consulta (`get`, `find`, `list`, `is`, `has`, `count`, `search` e semelhantes) rodam em ambiente somente leitura. O resto exige escrita liberada.
- Interpreta o Fault e mostra a mensagem. Gera exemplos em cURL, JavaScript e Java.
- Testado no 200qa: criar pasta, anexar arquivo (conteúdo em base64), consultar usuário, pasta e filhos.

## 4. Assistente IA (`/assistente`)

- Responde com base na documentação oficial (busca por texto, nomes de métodos citados e glossário português-inglês).
- Cada resposta cita as fontes `[n]` com link. Sem fonte relevante, não chama o modelo.
- O conteúdo recuperado é tratado como dado, não como instrução (proteção contra injeção).
- Limites: 8 por minuto e 300 por dia por usuário.

## 5. Diagnóstico de erros (`/diagnostico`)

- Cole um erro (HTTP, timeout, SOAP Fault, JSON ou XML inválido, falha de SDK) ou anexe uma execução do histórico.
- Segredos são ocultados **antes** de ir ao modelo e antes de gravar.
- Resultado: resumo, evidências, causas prováveis com nível de confiança (hipóteses marcadas), validações e próximos passos.

## 6. Análise de logs e configurações (`/analise`)

**Aba Logs (server.log)**
- Leitura em streaming no navegador, sem carregar o arquivo inteiro na memória, desenhado para arquivos de vários GB (o limite citado no projeto é 5 GB; o teste desta rodada usou um arquivo de 40 mil eventos).
- Cabeçalho do arquivo, **4 KPIs clicáveis**: erros, avisos, reinícios e problemas detectados.
- **Visão geral:** disponibilidade e reinícios (causa provável: OutOfMemory, FATAL, parada limpa, queda abrupta, possível crash loop), problemas conhecidos com passos de investigação e link para o artigo oficial, operações lentas.
- **Explorador de eventos:**
  - Histograma por nível com marcas de reinício; arraste para filtrar o período.
  - Agrupamento por padrão com barra de proporção; filtros por nível, categoria e texto.
  - Painel de detalhe: stack trace, **Ver contexto** (linhas antes e depois, lidas do arquivo), **Copiar para ticket**.
  - Atalhos: `/` busca, `j` e `k` navegam, `e` só erros, `g` agrupa, `Esc` fecha.
- **Contagens:** do arquivo inteiro. Os detalhes guardam as primeiras 15 e as últimas 5 ocorrências de cada padrão (avisos: 6 e 5), então todo padrão aparece. Com período selecionado a contagem é exata; com busca por texto aparece como aproximada (≈).
- **Operações lentas (JSChronos):** a partir de 30 s, com máximo, total acumulado, período e quantidade. Entende segundos, minutos e horas.
- **Perguntar à IA:** gaveta lateral sobre o log. Envia só o resumo da análise e os eventos relacionados à pergunta. Respostas com causa provável, confiança, evidências clicáveis `[L123]` (abrem a linha no explorador) e próximo passo. Sem armazenar a conversa.
- Regras de suporte embutidas: constraint duplicada em `FLUIG_RUNTIMEDATA` e `HISTOR_ACES` é tratada como benigna; Solr/Indexer fora do ar suprime falsos positivos de banco e timeout.

**Aba Configurações**
- Valida `standalone.xml`, `domain.xml`, `host.xml` e `standalone.conf` no navegador, com senhas mascaradas: JVM (`-Xms`, `-Xmx`, Metaspace), datasources e achados (memória acima da RAM, pool invertido, logger suprimido), com página oficial correspondente.

**Aba Diagnóstico**
- Correlações entre log e configuração (por exemplo, falha de banco no log contra o datasource da configuração).
- **Relatório técnico** em visão formatada ou Markdown, para copiar ou baixar (`.md`).

A análise fica no armazenamento da sessão do navegador e some ao fechar a aba.

## 7. Monitoramento (`/monitoramento`)

Requer ambiente com autenticação **Basic** (usuário administrador). O endpoint aceita só a sessão do portal.

Fontes consultadas, todas por GET:
- `/monitoring/api/v1/statistics/report` (equivalente a `/environment/api/v2/statistics`)
- `/environment/api/v2/monitors`
- `/license/api/v1/licenses`
- `/healthCheck` (público)

Abas:
- **Visão geral:** situação (saudável, atenção, crítico), KPIs com mini gráfico e variação, alertas por severidade e **Serviços de apoio** (Solr, servidor de licenças, e-mail, tempo real, OpenOffice, Analytics, Viewer, MS Office).
- **Recursos:** heap, memória do sistema, disco, diretório de logs; versão, uptime, threads, núcleos.
- **Banco e pools:** versão e driver; pools de conexão com alerta de estatística desligada.
- **Licenças:** usuários ativos, total e restantes por tenant.
- **Artefatos:** aplicativos, core e sistema instalados com md5.
- **Resumo:** texto formatado para colar no atendimento, com alternância para Markdown.

Ambiente e aba ficam na URL (link compartilhável). Atualização manual ou automática. A sessão do portal é reaproveitada por 10 minutos.

Automação e avisos:
- **Semáforo de todos os ambientes** no topo, pela última coleta guardada.
- **Tendência** (30 dias) e **previsão de disco cheio**.
- **Coleta de hora em hora** pelo Supabase (pg_cron).
- **Avisos** no sino do cabeçalho e, se configurado, no **Google Chat**: disco a partir de 80%, previsão de disco cheio em até 15 dias, Solr ou licenças em falha e alertas altos. Sem repetição por 24 h.
- **Resumo para o cliente** em linguagem simples e **exportação JSON**.

Configuração: `docs/configuracao-monitoramento.md`.

## 7.1 Inspetor (`/inspetor`)

- Somente leitura, com a sessão do portal (exige ambiente Basic; com OAuth as APIs de processo e dataset negam acesso).
- **Solicitação:** resumo (processo, situação, atividade atual, responsável, prazo), dicas (ex.: parada em subprocesso), campos do formulário agrupados com busca e filtro "Só preenchidos", tarefas, histórico e anexos.
- **Dataset:** busca por nome, escolha de campos pela estrutura, filtros (MUST, MUST_NOT, SHOULD), ordenação e limite. Exporta CSV e gera o código DatasetFactory equivalente.
- Ambiente, aba e número ficam na URL.

## 8. Histórico (`/historico`)

- Todas as execuções REST e SOAP do workspace, 25 por página, com busca e filtros (tipo, resultado, período, ambiente, só as minhas).
- Detalhe mascarado. Ações: reabrir no API Tester, diagnosticar, excluir (só as próprias).

## 9. Ambientes (`/ambientes`)

- Cadastro de ambientes (nome, URL base, tipo de autenticação, escrita liberada ou não) e credenciais. Apenas owner e admin.
- Tipos: nenhuma, Basic, Bearer, header customizado, OAuth 1.0a.
- O navegador nunca lê as credenciais.

## 10. Ajuda e Ctrl+K

- **Ajuda:** guia com 21 seções, também ingerido na base do assistente.
- **Ctrl+K:** vai a qualquer tela, alterna tema e menu, e busca erros do log já analisado (abre o explorador filtrado).

## Segurança

| Camada | Proteção |
|---|---|
| Rede | Bloqueio de faixas internas (IPv4 e IPv6), validação no DNS, sem redirecionamentos, só http e https |
| URL | Sempre montada a partir da base do ambiente; caminho que sai da base é recusado |
| Credenciais | AES-256-GCM, só no servidor; leitura apenas pelo admin client |
| Rotas `/api` | Exigem JSON e sessão; recusam requisição cross-site |
| Cabeçalhos | CSP, X-Frame-Options, HSTS, nosniff |
| Dados enviados à IA | Segredos ocultados no servidor; log bruto nunca enviado |
| Banco | Row Level Security por workspace; papéis owner, admin, member, viewer |

## Limites conhecidos

- Monitoramento só com ambiente Basic.
- IA depende de créditos na conta Anthropic do servidor.
- Análise de log restaurada após recarregar a página não permite "Ver contexto" (o arquivo precisa ser selecionado de novo) e tem stack traces truncados.
- A interface não altera o Fluig sem a liberação de escrita no ambiente.
