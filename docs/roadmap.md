# Sugestões para evoluir o projeto

Organizadas por impacto para o suporte e esforço. A coluna "Origem" liga cada item ao que foi dito na reunião ou encontrado na auditoria de 01/12/2026.

## Já entregue (01/12/2026)

Histórico de métricas e previsão de disco, avisos no app e Google Chat, coleta de hora em hora (Supabase), semáforo de todos os ambientes, resumo para o cliente, exportação JSON, multipart no API Tester, correções de envelope SOAP.

## Prioridade alta

| Item | Por que | Esforço | Origem |
|---|---|---|---|
| **Histórico de métricas do Monitoramento** | Hoje o painel mostra o momento. Guardar a coleta periódica (heap, disco, logs, usuários conectados) permite gráfico de tendência e projeção de "disco enche em N dias". Resolve o caso de cliente que esgota disco sem perceber. | Médio. Tabela no Supabase e coleta agendada (Vercel Cron). | Reunião |
| **Alertas por e-mail ou Teams** | Avisar o administrador quando um serviço entra em falha (Solr, licenças) ou o disco passa de 80%. | Médio. Depende do histórico de métricas. | Reunião |
| **Painel de todos os ambientes** | Uma tela com o semáforo de cada ambiente cadastrado, para o analista ver qual precisa de atenção primeiro. | Baixo. A coleta já existe, falta repetir por ambiente. | Reunião |
| **Relatório humanizado** | Texto didático para clientes sem equipe técnica ("a memória está em 85%; isso significa..."), gerado a partir do resumo do Monitoramento. | Baixo a médio. Reaproveita `buildMonitoringSummary` e a IA. | Rodrigo (reunião) |
| **Corpo multipart no API Tester** | Permite anexar arquivo por REST (`/ecm/upload`, `contentfiles/upload`). Hoje só o SOAP anexa. | Médio. | Auditoria A1 |
| **Exportar estatísticas em JSON** | Entregar o relatório bruto para outras ferramentas e IA. | Baixo. | Abner (reunião) |

## Prioridade média

| Item | Por que | Esforço |
|---|---|---|
| **Histórico de análises de log no banco** | Reabrir a análise de ontem e comparar com a de hoje. Os dados de log são sensíveis, então salvaria só o resumo e as contagens, nunca o texto. | Médio |
| **Comparar dois logs** (antes e depois de uma correção) | Mostrar o que sumiu, o que apareceu e o que mudou de volume. | Médio |
| **Análise de thread dump e GC log** | Complementa o server.log nos casos de lentidão e falta de memória. | Alto |
| **Segundo usuário para Monitoramento** | Ambientes OAuth1 não conseguem monitorar. Permitir cadastrar um usuário Basic só para isso. | Baixo |
| **`companyId` automático nos envelopes SOAP** | Evita o `0` que falha. | Baixo |
| **Listas opcionais vazias no envelope SOAP** | Evita Fault por item de exemplo (caso do `getDataset`). | Baixo |
| **Checklist de saúde pré-go-live** | Roteiro que roda as consultas de leitura e marca o que está fora do padrão. | Médio |
| **Importar coleção Postman** | Facilita a migração do que o analista já tem. | Médio |

## Prioridade baixa ou a avaliar

| Item | Observação |
|---|---|
| Versão em widget para o portal Fluig | Mencionado pela equipe de produto. Exige empacotar como EAR e decidir autenticação. |
| Busca nos artigos da Central dentro do Diagnóstico | A base já foi ingerida (764 artigos). Falta mostrar os artigos relacionados no resultado. |
| Modo escuro de gráficos com mais temas | Visual. |
| Reanálise do JSChronos com parâmetros (`params:`) | A linha seguinte ao tempo traz os parâmetros; ajuda a achar qual filtro deixa o dataset lento. |

## Itens de qualidade já mapeados (auditoria)

- Mostrar o exemplo original quando o corpo da documentação não vira JSON válido (20 casos).
- Resumos ausentes: 38 no REST antigo e 91 no SDK.
- Dica de permissão quando o Fluig responde `NotFoundException` a um GET de documento.
- Recarregar créditos da conta Anthropic.

## Alinhamento com os próximos passos da reunião

| Ação da reunião | Como o projeto ajuda |
|---|---|
| Compartilhar a análise de logs com a equipe | Já está publicada. Falta um guia curto de uso: `docs/funcionalidades.md`. |
| Escrever o esboço da solução unificada | O Monitoramento e a Análise já compartilham identidade visual, menu e Ctrl+K. Falta o histórico de métricas para a visão proativa. |
| Demonstrações internas de IA | Roteiro em `docs/apresentacao-roteiro.md`. Precisa de créditos na conta Anthropic. |
| Protótipo funcional para obter orçamento | O produto atual serve como protótipo. Os números de impacto (chamados evitados, tempo de análise) ainda precisam ser medidos. |
