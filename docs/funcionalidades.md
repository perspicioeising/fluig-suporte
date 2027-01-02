# Fluig Hubble: manual de funcionalidades

Ferramenta web para suporte e desenvolvimento no **TOTVS Fluig**: consulta a documentação oficial, monta e testa integrações REST e SOAP, analisa o server.log e os arquivos de configuração, monitora ambientes e usa IA (LYNN, da TOTVS) com fonte citada.

Produção: `https://www.fluighubble.com.br` · Guia detalhado de Análise de logs, Monitoramento e Avaliações: PDF `docs/hubble-guia-analise-monitoramento-avaliacoes.pdf`.

## Princípios

1. **Só documentação oficial.** Catálogo, base do assistente e regras de log e configuração vêm de api.fluig.com, Javadoc do SDK, TDN e Central de Atendimento TOTVS. O que a documentação não diz vira marcador (`SUA_SENHA`, `{param}`) ou "informação insuficiente". Orientação do time de suporte aparece identificada como tal.
2. **O app não altera o Fluig sozinho.** Escrita (POST, PUT, PATCH, DELETE e SOAP que não seja consulta) exige liberação explícita no ambiente. O padrão é somente leitura; Monitoramento e DevTools só fazem GET.
3. **Segredos não chegam ao navegador.** Credenciais dos ambientes são cifradas (AES-256-GCM) e usadas só no servidor.
4. **Log e configuração não saem do navegador.** São lidos localmente; só um resumo, sem segredos, vai à IA quando você pede.
5. **Dados isolados por workspace** (Row Level Security no Supabase).

## Mapa das telas

| Tela | Para que serve | Rota |
|---|---|---|
| Início | Avisos, saúde de todos os ambientes, atalhos e execuções recentes | `/dashboard` |
| Catálogo | Pesquisar APIs, testar, gerar código e perguntar à IA no mesmo lugar | `/catalogo` |
| Assistente IA | Perguntas sobre o Fluig com resposta citando a documentação | `/assistente` |
| Análises | server.log, configurações, diagnóstico e DevTools | `/analise` |
| Monitoramento | Saúde, linha do tempo, recursos, banco, licenças e artefatos de um ambiente | `/monitoramento` |
| Histórico | Execuções REST e SOAP do workspace | `/historico` |
| Ambientes · Workspaces · Perfil (menu da conta) | Cadastro e credenciais · workspaces, membros e links de convite · dados do usuário | `/ambientes`, `/clientes`, `/conta` |
| Ajuda (menu da conta) | Guia de uso | `/ajuda` |
| Catálogo: Chamada livre | Caminho REST fora do catálogo (botão ao lado da busca e "Chamar este caminho"), com o mesmo testador da aba Testar. `/tester`, `/soap` e `/construtor` redirecionam | `/catalogo/chamada` |
| Diagnóstico | Tela completa aberta pelo "Diagnosticar" do Histórico e das respostas (fora da busca) | `/diagnostico` |
| Área interna (equipe) | Fila de avaliações e visualizador da base de conhecimento | `/interno/avaliacoes`, `/interno/base-conhecimento` |

Navegação: menu lateral recolhido por padrão (`Ctrl+B` expande), paleta de comandos `Ctrl+K`, tema claro e escuro.

## 1. Catálogo de APIs

- **Base:** 1.441 entradas oficiais (273 REST novo, 572 REST antigo, 230 SOAP, 366 SDK) e 10.691 parâmetros.
- Busca ao digitar, vários termos, nos textos originais e traduzidos. Filtros: tipo, método, assunto e grupo; registros por página salvos.
- Detalhe em duas colunas: **Código** e **Testar** (REST) à esquerda, **Assistente** e **Diagnosticar** à direita (recolhível). Um erro no Testar abre o Diagnóstico preenchido.
- Textos em inglês recebem tradução automática, marcada e com opção de ver o original.

## 2. Testar e gerar código

- **Aba Testar e Chamada livre (`/catalogo/chamada`, antigo `/tester`):** query, headers e corpo (JSON, XML, texto, formulário, multipart com arquivo até 3 MB). Autenticação aplicada no servidor (Basic, Bearer, header, OAuth 1.0a). `{param}` não resolvido bloqueia o envio. Histórico mascarado.
- **Aba Código (antigo Construtor):** exemplos em cURL, JavaScript, Java, JSON e XML/SOAP só com o que a documentação informa; "Testar com estes valores" leva o preenchido para a aba Testar.
- **Testar SOAP (aba Testar dos métodos SOAP; antigo `/soap`):** importa o WSDL do serviço quando falta, mostra a estrutura de entrada e saída; WSDL por arquivo ou do ambiente, envelope com valores de exemplo, credenciais trocadas no servidor, guarda de escrita por nome da operação, leitura do Fault.

## 3. Assistente IA (`/assistente`)

- Busca híbrida na documentação oficial (palavras-chave no Supabase + base semântica no LYNN) e resposta com fontes `[n]`. Sem fonte relevante, não chama o modelo.
- **Histórico completo:** carrega 100 conversas por vez e o restante ao rolar, com busca pelo título no servidor e grupos por Hoje, Ontem, Últimos 7 dias e por mês. Link de conversa antiga (`?c=`) abre direto.
- **Copiar** tira as marcas `[1]`, `[1, 3]`, mantendo código e links, para colar no ticket.
- 👍/👎 em cada resposta (veja a seção 9).

## 4. Diagnóstico de erros (`/diagnostico`)

Cole um erro (HTTP, timeout, SOAP Fault, JSON/XML inválido, SDK) ou anexe uma execução do histórico. Segredos são ocultados antes da IA e antes de gravar. Resultado: resumo, evidências, causas prováveis com confiança, validações e próximos passos.

## 5. Análises (`/analise`)

Quatro abas: **Logs**, **Configurações**, **Diagnóstico** e **DevTools**. O detalhe passo a passo, com exemplos, está no PDF.

**Logs (server.log)**
- Arraste o arquivo ou use **Baixar do ambiente** (log completo do Controle de log do Fluig, em zip). Leitura em paralelo no navegador; arquivos de vários GB (testado com 13,5 GB).
- **KPIs** clicáveis (erros, avisos, reinícios, problemas conhecidos) com mini gráfico.
- **Visão geral:** leitura rápida no topo ("Há problemas graves neste log" + **Por onde começar**, com atalhos) e acordeões com gravidade visível fechados: Disponibilidade e reinícios (crash loop), Problemas conhecidos (causa, passos e artigo oficial, "Este artigo resolveu?"; inclui as mensagens Documentadas, iguais às citadas em artigos oficiais e sem regra própria), Erros sem regra conhecida e Operações lentas (JSChronos, com o artigo de datasets avançados quando envolve dataset).
- **Explorador:** histograma com reinícios, agrupamento por padrão (URLs e números normalizados), filtros, detalhe fixo ao rolar, mensagem longa recolhida, Ver contexto, Copiar para ticket, atalhos de teclado.
- **Ambiente:** versão do Fluig em destaque e blocos (plataforma, Java, sistema, servidor), com **Copiar ambiente**.
- **Perguntar à IA:** chat sobre o log com evidências `[L123]` clicáveis e blocos por problema (confiança, próximo passo).
- A análise fica salva neste navegador (IndexedDB), por usuário, até **Limpar análise**, que também apaga a cópia do log baixado do ambiente e as consultas do DevTools (todos os ambientes). Ao **Sair**, as consultas do DevTools são apagadas.

**Configurações**
- Valida `standalone.xml` (2.0+), `domain.xml` e `host.xml` (até 1.8.2), `standalone.conf` e `standalone.conf.bat`, no navegador, com senhas mascaradas e valores `${env.X:padrão}` resolvidos.
- Placar por gravidade, abas por arquivo (com identificação e remoção), resumo (memória, upload, HTTPS, tempo de transação, filas EJB, rotação do log, wsdl-host, JAVA_HOME) e achados por assunto com valor **atual × recomendado** e artigo. São 41 cenários mapeados (`docs/cenarios-configuracao.md`), entre eles o HTTPS só com TLS 1.3, pools abaixo de 300, filas EJB, memória acima de 12g, server.log sem limite de tamanho e o JAVA_HOME de Linux num `.bat`. Regras entre arquivos: domain sem host, standalone sem conf, mistura de versões, host.xml × conf com memória divergente.
- **Comparar dois arquivos:** por assunto (diferenças reais separadas das esperadas, como IP, servidor e banco) ou linha a linha (trechos recolhíveis com o elemento de cada lado e opção de ocultar mudanças só de IP/números).

**Diagnóstico**
- Placar (log, configuração, correlações), correlações automáticas e o **Relatório técnico** em cartões com selo de situação, no padrão do Resumo do monitoramento; **Copiar** leva o Markdown.

**DevTools** (`?aba=devtools`): solicitação (resumo, dicas, campos, tarefas, histórico, anexos) e dataset (campos, filtros, ordenação, CSV, código DatasetFactory), só leitura com a sessão do portal.

## 6. Monitoramento (`/monitoramento`)

Requer ambiente com **acesso ao portal** (usuário administrador). Só GET: statistics/report, monitors, licenças e healthCheck.

- **Visão geral:** situação, KPIs com variação, Precisa de atenção, Serviços de apoio, projeção de disco.
- **Linha do tempo:** gráficos por indicador (heap Old Gen, memória da JVM com 90% do -Xmx, servidor, disco, Metaspace, usuários, threads, latência, logs, alertas) de 6 h a 30 dias, com pico, reinícios marcados, idade da leitura e **comparação entre os nós do cluster**. CSV e JSON.
- **Recursos, Banco e pools, Licenças, Artefatos** e **Resumo** (técnico ou para o cliente).
- **Coleta agendada** pelo Supabase a cada 15 min; intervalo por ambiente (15, 30 ou 60 min, padrão 15) no cadastro do ambiente. Histórico de 30 dias.
- **Avisos** no sino e no Google Chat (disco, previsão de disco cheio, Solr/licenças, pico de memória, alertas altos), sem repetir por 24 h; **resumo semanal** às segundas 08:00.
- Saúde de todos os ambientes no **Início**. Configuração: `docs/configuracao-monitoramento.md`.

## 7. Histórico (`/historico`)

Execuções REST e SOAP do workspace, com busca e filtros, detalhe mascarado, abrir no catálogo (Chamada livre), diagnosticar e excluir (só as próprias).

## 8. Ambientes, membros e widget

- **Ambientes (`/ambientes`):** nome, URL, autenticação da API, acesso ao portal, escrita liberada ou não, Ativo/Inativo e intervalo de coleta. Só owner e admin; o navegador nunca lê as credenciais.
- **Workspaces (`/clientes`):** times TOTVS, clientes e workspaces pessoais; papéis (owner, admin, member, viewer); convite por e-mail ou por **link** (papel, validade de 1/7/30 dias, limite de usos e domínio aceito opcionais; só o hash do token fica no banco). Página pública do link: `/convite/[token]`.
- **Workspace ativo:** escolhido no menu da conta (cookie `fis-ws`) ou pelo ambiente selecionado no cabeçalho; vale para coleções, conversas e avisos.
- **Cadastro:** sem convite, só e-mail de fora da TOTVS ganha workspace pessoal; e-mail TOTVS (`totvs.com.br` e subdomínios, `totvs.com`, `fluig.com`) e cadastro por link não ganham.
- **Visão da equipe na mesma tela Workspaces:** abas Workspaces e Pessoas (`/clientes?visao=pessoas`; `/interno/usuarios` redireciona para lá); renomear workspaces, transferir pessoas (mover leva junto conversas, histórico, diagnósticos, avaliações, coleções, WSDLs e, se marcado, os ambientes que a pessoa criou; adicionar mantém nos dois), mover ambientes entre workspaces (coletas, avisos e tokens do widget vão junto), definir o tipo, arquivar e excluir workspace vazio (só se não sobrou nenhum dado; confirma pelo nome). Tudo auditado.
- **Widget do Fluig:** o pacote `hubble_painel` (`npm run build:fluig-widget`) leva o painel para dentro do portal; o widget chama `/api/widget/v1/*` com token `hbw_`.

## 9. Avaliações e qualidade das respostas

- **👍/👎** no Assistente, no chat do log, no Catálogo e no artigo indicado para um problema do log ("Este artigo resolveu?"). No 👎, motivo opcional (incorreta, incompleta, fonte errada, desatualizada, não respondeu, outro) e comentário.
- **Lacunas automáticas:** quando o assistente responde que a documentação não traz a informação, a resposta entra sozinha na fila ("Detectada automaticamente").
- **Fila de revisão (`/interno/avaliacoes`, equipe):** filtros, métricas por superfície e motivo, versão da configuração de cada resposta, revisão (Revisado, **Virou caso de teste**, Descartado) com anotação e exportação CSV.
- **Avaliação automática (`npm run avaliar`):** refaz as perguntas dos casos de teste no app publicado, confere se a fonte esperada foi citada e, opcionalmente, pede a um juiz (LYNN) que compare com a resposta esperada; aponta regressões em relação à rodada anterior.

## 10. Ajuda e Ctrl+K

- **Ajuda:** guia por seções, também ingerido na base do assistente.
- **Ctrl+K:** vai a qualquer tela, alterna tema e menu e busca erros do log já analisado.

## Segurança

| Camada | Proteção |
|---|---|
| Rede | Bloqueio de faixas internas (IPv4 e IPv6), validação no DNS, sem redirecionamentos, só http e https |
| URL | Sempre montada a partir da base do ambiente |
| Credenciais | AES-256-GCM, só no servidor |
| Rotas `/api` | JSON, sessão, mesma origem, limite de uso; cron por segredo; widget por token |
| Cabeçalhos | CSP, X-Frame-Options, HSTS, nosniff |
| IA | Segredos e dados pessoais ocultados no servidor; log bruto nunca enviado |
| Banco | Row Level Security por workspace |

## Limites conhecidos

- Monitoramento e DevTools exigem acesso ao portal com usuário administrador.
- As respostas de IA dependem do agente do LYNN configurado no servidor.
- "Ver contexto" de uma análise restaurada pede o arquivo de novo (só é anexado, sem reanalisar).
- Regras de log e configuração cobrem o que a documentação descreve; erros de customização do cliente costumam aparecer em "Erros sem regra conhecida".
