# Sugestões para evoluir o projeto

Organizadas por impacto para o suporte e esforço. Atualizado em 19/12/2026.

## Já entregue

| Quando | Entrega |
|---|---|
| até 01/12 | Histórico de métricas e previsão de disco, avisos no app e no Google Chat, semáforo de todos os ambientes, resumo para o cliente, exportação JSON, multipart no API Tester, correções de envelope SOAP |
| até 10/12 | Acesso ao portal separado da autenticação da API (monitoramento também em ambientes OAuth), coleta a cada 15 min com intervalo por ambiente, resumo semanal, nó do cluster por coleta, limite de uso e auditoria, área interna da equipe, widget do Fluig Hubble para o portal Fluig, IA no LYNN |
| até 17/12 | Análise de log em paralelo e salva no navegador, baixar o log do ambiente, citações da documentação no log, parâmetros do JSChronos, busca híbrida (Supabase + LYNN) |
| 19/12 | Monitoramento redesenhado (linha do tempo com reinícios, comparação entre nós, idade da leitura); avaliações 👍/👎 com fila de revisão, lacunas automáticas e `npm run avaliar`; base de conhecimento interna; aba Configurações com 41 cenários, conf.bat e comparação de dois arquivos; Visão geral do log com leitura rápida; Diagnóstico no padrão do Resumo; novas regras do log (Solr que responde com erro, fuso horário, sincronização presa, permissões, Identity 401, formulário em branco); histórico completo do Assistente e copiar sem citações |

## Prioridade alta

| Item | Por que | Esforço |
|---|---|---|
| **Regras para os erros mais frequentes sem regra** | Nos logs de exemplo, 70% a 90% dos eventos de erro dos ambientes menores ficam em "Erros sem regra conhecida" (customizações do cliente, PDF corrompido, LDAP com referral, `Data too long for column 'LOGIN'`). Cada regra precisa de artigo ou orientação do time. Ponto de partida: `docs/mensagens-de-log-na-base.md`. | Baixo por regra |
| **Comparar dois logs** (antes e depois de uma correção) | Mostrar o que sumiu, o que apareceu e o que mudou de volume. A comparação de configurações já existe e serve de modelo. | Médio |
| **Medir o impacto** | Tempo de análise e chamados resolvidos com o Fluig Hubble, a partir das avaliações e do uso. | Médio |

## Prioridade média

| Item | Por que | Esforço |
|---|---|---|
| **Histórico de análises no banco** | Reabrir a análise de ontem em outro computador. Salvaria só o resumo e as contagens, nunca o texto do log. | Médio |
| **Análise de thread dump e GC log** | Complementa o server.log nos casos de lentidão e falta de memória. | Alto |
| **Versão do Fluig na busca do assistente** | Priorizar a documentação da versão do ambiente. Adiado a pedido. | Médio |
| **`companyId` automático e listas opcionais vazias no envelope SOAP** | Evita o `0` que falha e o Fault por item de exemplo (`getDataset`). | Baixo |
| **Checklist de saúde pré-go-live** | Roteiro que roda as consultas de leitura e as regras de configuração e marca o que está fora do padrão. | Médio |
| **Importar coleção Postman** | Facilita a migração do que o analista já tem. | Médio |

## Prioridade baixa ou a avaliar

| Item | Observação |
|---|---|
| Acesso ao Zendesk pela IDeIA/Carol | Em espera (depende de acesso). |
| Fórum Fluiggers | Os termos proíbem robô; só com autorização. |
| CSV de erros do Oracle na Análise | Não priorizado. |

## Itens de qualidade já mapeados (auditoria de 01/12)

- Mostrar o exemplo original quando o corpo da documentação não vira JSON válido (20 casos).
- Resumos ausentes: 38 no REST antigo e 91 no SDK.
- Dica de permissão quando o Fluig responde `NotFoundException` a um GET de documento.
