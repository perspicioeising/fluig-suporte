# Auditoria funcional — Fluig Integration Studio

**Data:** 01/12/2026
**Ambiente de teste:** 200qa (`https://200qa.fluig.io`), tenant 1
**Método:** os testes usaram o código do próprio aplicativo (parser de WSDL, gerador de envelope, guarda de escrita, montagem de URL, autenticação OAuth1/Basic e proteção SSRF) executando chamadas reais contra o 200qa. Não foi uma automação da interface: telas, banco do app e login do usuário não entraram nesta rodada.
**Credenciais:** não constam neste documento. Usuários usados: `admin` (ambiente Basic) e `abnerapi` (ambiente OAuth1).

## 1. Resumo

| Área | Resultado |
|---|---|
| SOAP: importar e interpretar WSDL | 9 serviços importados, 0 falhas, 0 envelopes inválidos |
| SOAP: criar pasta | Funcionou (documento 19492) |
| SOAP: anexar arquivo | Funcionou (documento 19493, arquivo `.txt` em base64) |
| SOAP: consultas | `getColleague`, `getFolder` e `getChildren` funcionaram; `getDataset` com o envelope de exemplo falhou (ver A3) |
| REST (OAuth1): consultas | `maxUploadSize`, `users/getCurrent`, `listDocument` e `dataset-handle/search` funcionaram |
| REST (OAuth1): criar pasta | Funcionou na pasta 1 (documento 19494); na raiz e na pasta do admin foi negado por permissão do usuário, como esperado |
| REST: anexar arquivo | Não é possível pelo API Tester (ver A1) |
| Monitoramento (Environment v2) | `/v2/monitors` e `/v2/statistics` funcionam com sessão do portal; OAuth1 e Basic puro são recusados (403/401) |
| Catálogo | 1.441 entradas, 0 slugs duplicados, 10.691 parâmetros |
| Geradores de código REST | 845 entradas sem nenhuma exceção |

Limpeza: os documentos 19492, 19493 e 19494 (todos com prefixo `ZZ_TESTE_FIS`) foram enviados para a lixeira do Fluig com `deleteDocument`. Eles não foram destruídos definitivamente.

## 2. Evidências

### 2.1 SOAP

Serviços importados do 200qa e interpretados pelo app:

| Serviço | Operações | Classificadas como leitura | Envelopes com erro |
|---|---|---|---|
| ECMFolderService | 42 | 24 | 0 |
| ECMDocumentService | 64 | 30 | 0 |
| ECMDatasetService | 14 | 8 | 0 |
| ECMWorkflowEngineService | 90 | 44 | 0 |
| ECMColleagueService | 36 | 22 | 0 |
| ECMGroupService | 16 | 10 | 0 |
| ECMCardService | 10 | 2 | 0 |
| ECMCardIndexService | 30 | 14 | 0 |
| ECMColleagueGroupService | 14 | 8 | 0 |
| ECMCompanyService | 10 | 4 | 0 |

(ECMFormService, ECMDashboardService e outros nomes testados retornaram 404 porque não existem com esse nome neste Fluig. Não é falha do app.)

Chamadas executadas:

| Operação | Tipo | HTTP | Tempo | Resultado |
|---|---|---|---|---|
| `ECMColleagueService.getColleague` | leitura | 200 | 125 ms | Retornou o usuário admin |
| `ECMFolderService.createSimpleFolder` | escrita | 200 | 669 ms | Pasta criada, `documentId` 19492 |
| `ECMFolderService.getFolder` | leitura | 200 | 150 ms | Pasta lida |
| `ECMDocumentService.createSimpleDocument` | escrita | 200 | 611 ms | Arquivo anexado, `documentId` 19493 |
| `ECMFolderService.getChildren` | leitura | 200 | 190 ms | Listou o arquivo dentro da pasta |
| `ECMDatasetService.getDataset` | leitura | 500 | 156 ms | Fault "Retorno de dataset inválido" (ver A3) |
| `ECMFolderService.deleteDocument` ×3 | escrita | 200 | n/d | Limpeza |

A guarda de escrita classificou corretamente `create*` e `delete*` como escrita e `get*` como leitura.

### 2.2 REST (usuário `abnerapi`, OAuth1)

| Chamada | HTTP | Observação |
|---|---|---|
| `GET /api/public/ecm/document/maxUploadSize` | 200 | 104.857.600 bytes (100 MB) |
| `GET /api/public/2.0/users/getCurrent` | 200 | Usuário autenticado: `abnerapi` |
| `GET /api/public/ecm/document/listDocument/0` | 200 | Lista documentos da raiz |
| `GET /dataset/api/v2/dataset-handle/search?datasetId=colleague&limit=2` | 200 | Retornou colunas e valores vazios |
| `GET /api/public/ecm/dataset/datasets` | 500 | `NotAllowedException` (permissão do usuário) |
| `GET /api/public/2.0/documents/19492` | 500 | `NotFoundException` (a pasta é do admin e este usuário não a enxerga) |
| `POST /api/public/ecm/document/createFolder` (`parentId` 0) | 500 | "Only the administrator has permission to publish in the root" |
| `POST /api/public/ecm/document/createFolder` (`parentId` 19492) | 500 | `ECMNoPermissionOnFolderException` |
| `POST /api/public/ecm/document/createFolder` (`parentId` 1) | 200 | Pasta criada, `id` 19494 |

As respostas 500 acima vêm do Fluig e refletem permissões do usuário `abnerapi`. O app repassou o corpo do erro sem alterá-lo.

### 2.3 Environment v2 (Swagger em `api.fluig.com/latest/environment/swagger-ui/`)

O Swagger descreve quatro endpoints sob `basePath` `/environment/api`:
`GET /v2/monitors`, `GET /v2/monitors/{monitorName}`, `GET /v2/statistics`, `GET /v2/statistics/{statisticName}`.

| Teste | Resultado |
|---|---|
| Sessão do portal (`j_security_check`) | 200 nos quatro endpoints |
| Basic puro | 401 `FDNUnauthenticatedAccessDeniedException` |
| OAuth1 | 403 |
| `/v2/statistics` x `/monitoring/api/v1/statistics/report` | Mesmas 19 chaves de dados: o v2 é a versão documentada do mesmo relatório |
| `/v2/monitors` | Dado novo: estado de Solr, e-mail, licenças, tempo real, OpenOffice, Analytics, Viewer e MS Office |

Implementado no app (commit `41b7817`): o Monitoramento agora consulta `/v2/monitors` junto com o relatório e as licenças, mostra o painel "Serviços de apoio" e gera alerta para cada serviço em falha. No 200qa: Solr, servidor de licenças, e-mail e tempo real em falha; OpenOffice operando; Analytics, Viewer e MS Office não monitorados.

## 3. Achados

Severidade: **M** média, **B** baixa. Nenhum achado alto.

| # | Sev. | Achado | Recomendação |
|---|---|---|---|
| A1 | M | O API Tester só envia corpo `json`, `xml`, `text` ou `form`. Não há multipart nem binário, então não dá para anexar arquivo por REST (`/ecm/upload`, `contentfiles/upload`). O anexo funciona só pelo SOAP. | Adicionar corpo `multipart/form-data` com seleção de arquivo no Tester. Enquanto isso, orientar o uso do SOAP `createSimpleDocument` com `filecontent` em base64 |
| A2 | B | O envelope SOAP de exemplo preenche `companyId` com `0`. O tenant real costuma ser `1`; com `0` a chamada falha ou retorna vazio. | Preencher `companyId` automaticamente a partir do ambiente (por exemplo, lendo o tenant uma vez) ou avisar no formulário |
| A3 | M | O envelope de `getDataset` traz um item de `constraints` com `fieldName` "string". Executado sem edição, o Fluig devolveu Fault, provavelmente por causa desse filtro de exemplo (não repeti o teste sem ele). Outras operações com listas opcionais podem ter o mesmo efeito. | Gerar listas opcionais vazias por padrão e mostrar o item de exemplo como comentário |
| A4 | B | 20 dos 152 exemplos de corpo da documentação oficial continuam sem virar JSON válido depois da normalização (exemplos: `createDocument/{uploadId}`, `push/register`, `community/update`, `cardindexes/create`, `post/publish`, `articles/update`). | Mostrar o exemplo original com aviso "formato da documentação, edite antes de enviar" e não o corpo quebrado |
| A5 | B | 38 entradas do REST antigo e 91 do SDK não têm resumo no catálogo (a fonte oficial não traz). | Gerar um resumo curto pela IA marcado como "resumo gerado" ou exibir só o nome e a assinatura |
| A6 | B | Um GET de documento devolveu `NotFoundException` para uma pasta que existe, criada por outro usuário (provavelmente falta de permissão, não confirmado). O usuário pode achar que o documento não existe. | No Tester, ao receber `NotFoundException` em GET de documento, sugerir "ou o usuário não tem permissão" |
| A7 | M | O Monitoramento só funciona com ambiente Basic (sessão do portal). Ambientes OAuth1 recebem 403. | Manter a mensagem atual. Permitir cadastrar um segundo usuário Basic só para monitoramento no mesmo ambiente |
| A8 | B | A conta Anthropic usada pelo servidor está sem créditos. Assistente, Diagnóstico e chat do log retornam mensagem de erro. | Recarregar em Plans & Billing |

## 3.1 Correções aplicadas (01/12/2026, após a auditoria)

| # | Situação | O que mudou | Verificação |
|---|---|---|---|
| A1 | Corrigido | API Tester ganhou corpo **Multipart (arquivo)**: campos de texto e um arquivo (até 3 MB). O servidor monta o corpo; o arquivo não vai para o histórico nem para coleções. | No 200qa (OAuth1): `POST /ecm/upload` com o arquivo → 200; em seguida `POST /api/public/ecm/document/createDocument` com `attachments` → documento 19495 criado (removido depois). `/api/public/2.0/contentfiles/upload` e `/content-management/api/v2/documents/upload/{fileName}` responderam `NotSupportedException` neste ambiente, também com sessão do portal. |
| A2 | Corrigido | `companyId` sai como `1` no envelope de exemplo, com comentário para conferir o tenant. Valor informado continua valendo. | Teste unitário |
| A3 | Corrigido | Listas opcionais repetíveis (filtros, campos, ordem, anexos) saem como **comentário** quando nenhum valor foi informado. Se o usuário informar um campo de dentro da lista, o item é enviado. | No 200qa: `getDataset` do dataset `colleague` → 200 com 75 linhas sem filtros e 1 linha com filtro por `colleagueId` |
| A4 | Corrigido | Aviso no Testar quando o exemplo da documentação não é JSON válido. | tsc/eslint |
| A6 | Corrigido | Aviso na resposta quando o Fluig devolve `NotFoundException`: pode ser falta de permissão. | tsc/eslint |
| A5, A7, A8 | Aberto | Resumos ausentes; Monitoramento só com Basic; créditos da Anthropic. | |

Além das correções: **histórico de métricas** do Monitoramento (migration `20261201000008_monitoring_snapshots.sql`, validada em PGlite e aplicada duas vezes sem erro), painel **Tendência** com projeção de quando o disco enche, e coleta diária agendada (`/api/cron/monitoring`, protegida por `CRON_SECRET`).

## 4. O que não foi testado

- Interface (cliques, atalhos, layout em celular, temas claro e escuro) nesta rodada.
- Fluxo de login, cadastro e papéis do workspace.
- Respostas reais do Assistente, Diagnóstico e chat do log (sem créditos).
- Operações de workflow (`ECMWorkflowEngineService`): apenas importadas, não executadas.
- Importação de WSDL pela tela (upload de arquivo) e gravação no Storage.

## 5. Como repetir

Os scripts usados eram temporários e foram removidos. Para repetir, execute as mesmas chamadas pelo API Tester e pelo Laboratório SOAP, com o prefixo `ZZ_TESTE_FIS` nos nomes criados, e remova com `ECMFolderService.deleteDocument` ao final.
