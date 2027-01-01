# Roteiro da apresentação: Fluig Hubble

Público: time de suporte, produto e gestão (reunião sobre monitoramento unificado e demonstrações internas de IA).
Duração sugerida: 20 minutos, 12 slides, mais 8 minutos de demonstração.

## Mensagem central

Uma única ferramenta para o analista de suporte investigar um atendimento do começo ao fim: ver a saúde do ambiente, ler o log, achar a causa com fonte oficial e testar a correção, sem sair da tela e sem expor dados do cliente.

## Slides

**1. Título**
Fluig Hubble. Suporte mais rápido, com fonte oficial.

**2. O problema** (da reunião)
- Lentidões recorrentes e disco cheio sem aviso: falta visibilidade proativa.
- Picos de uso depois de vender novas soluções (por exemplo, 2.000 acessos da admissão digital) sem redimensionar a infraestrutura.
- Cada analista usa um conjunto diferente de ferramentas.

**3. A proposta**
Unir as ferramentas de estatísticas (Abner) e de análise de logs (Bruno) numa tela só, no mesmo padrão visual.

**4. Visão geral do produto**
Mostrar o mapa: Catálogo, Análise, Monitoramento, Histórico, Configurações, Ajuda e Ctrl+K.

**5. Monitoramento**
- Situação do ambiente em um olhar: saudável, atenção ou crítico.
- Dados: heap, disco, diretório de logs, banco, pools, licenças e healthCheck.
- Novidade: **serviços de apoio** (Solr, e-mail, licenças, tempo real) pela API Environment v2.
- Resumo pronto para colar no atendimento.
- Exemplo real do 200qa: log de 50 GB, Solr e servidor de licenças em falha.

**6. Análise de logs no navegador**
- O arquivo não sai do computador. Lê arquivos grandes em streaming.
- 4 números: erros, avisos, reinícios, problemas detectados.
- Reinícios com causa provável (OutOfMemory, queda abrupta, crash loop).

**7. Explorador de eventos**
- Histograma com marcas de reinício e seleção de período.
- Padrões agrupados com percentual do total; contagem exata por período.
- Detalhe: stack trace, linhas antes e depois, copiar para ticket.

**8. Problemas conhecidos e operações lentas**
- Padrões reconhecidos, passos de investigação e link para o artigo oficial.
- Operações lentas com tempo total perdido. Exemplo do log de demonstração: um dataset executou 323 vezes acima de 30 s, máximo de 405 s.

**9. IA com evidência**
- "Perguntar à IA" sobre o log: causa provável, confiança, evidências clicáveis e próximo passo.
- Só um resumo vai ao servidor. Nada é guardado. Segredos ocultados.
- Quando não há evidência suficiente, a IA diz isso.

**10. Catálogo e testes**
- 1.441 entradas oficiais, busca instantânea.
- Na mesma tela: documentação, testar a chamada, gerar código, perguntar à IA e diagnosticar o erro.
- Validado no 200qa: criar pasta e anexar arquivo por SOAP; criar pasta e consultar por REST.

**11. Segurança e governança**
- Somente leitura por padrão; escrita só com liberação por ambiente.
- Credenciais cifradas, nunca no navegador; sem acesso a rede interna; dados isolados por workspace.

**12. Próximos passos**
- Regras para os erros de customização mais frequentes.
- Comparar dois logs (antes e depois de uma correção).
- Medir o impacto (tempo de análise, chamados resolvidos).
- Detalhes em `docs/roadmap.md`.

## Roteiro de demonstração (8 minutos)

1. **Monitoramento (2 min).** Abrir o ambiente 200qa. Mostrar a situação geral, o painel Serviços de apoio e a aba Resumo. Copiar o resumo.
2. **Log (4 min).** Subir o `server.log` de demonstração. Clicar no KPI Erros. Selecionar um período no histograma. Abrir um padrão, clicar em Ver contexto e em Copiar para ticket. Ir para Visão geral e mostrar a operação lenta. Clicar em Perguntar à IA e abrir uma evidência `[L...]`.
3. **Catálogo (2 min).** Buscar `createFolder`. Abrir a aba Testar, executar no 200qa e mostrar o histórico.

Antes de demonstrar a IA, confirmar que o agente do LYNN responde (abrir o Assistente e fazer uma pergunta).

## Perguntas que costumam surgir

| Pergunta | Resposta |
|---|---|
| O log do cliente vai para algum servidor? | Não. A leitura é no navegador. Só um resumo, sem segredos, vai à IA quando você pede. |
| O app pode alterar o ambiente do cliente? | Só se a escrita estiver liberada no ambiente. O padrão é somente leitura. |
| Funciona com qualquer ambiente? | O Monitoramento e o DevTools exigem acesso ao portal com usuário administrador (cadastrado no ambiente, mesmo que a API use OAuth). Catálogo, testes, logs e configurações funcionam com todos os tipos. |
| A IA inventa? | Ela só usa o contexto do log e a documentação oficial, cita a fonte e marca hipóteses. Pode errar; a evidência clicável existe para conferir. |
| Dá para virar módulo do Fluig? | Já existe o widget hubble_painel para o portal Fluig (npm run build:fluig-widget), que usa a API do Fluig Hubble com token. |
