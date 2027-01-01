---
inclusion: manual
---

# Situação do projeto (validada em 23/12/2026)

Fotografia do que está pronto, para seguir o desenvolvimento com precisão. Puxe com `#project-status`. Ao fazer uma entrega grande, atualize a data e o que mudou. O que falta fazer está em `docs/roadmap.md`.

## Verificação do código

| Verificação | Resultado |
|---|---|
| `npx tsc --noEmit` | sem erros |
| `npx eslint src` | sem erros nem avisos |
| `npm test` | 535 testes em 76 arquivos, todos passando |
| `npm run build` | ok: 44 páginas, 17 rotas de API, proxy |

Último commit validado: `0e898da` (assistente do log busca a documentação pelas regras detectadas na análise).

## Tamanho por área (arquivos versionados)

- `src/modules/support`: 62 arquivos, ~13 mil linhas. É o maior módulo: log, configuração, diagnóstico e chat do log.
- `monitoring` (28 arquivos, ~4,7 mil linhas), `environments` (~3,4 mil), `inspector` (~3,3 mil), `workspaces` (~2,7 mil), `assistant` (~2,7 mil) e `soap` (~2,1 mil).
- Os demais módulos têm até ~1,5 mil linhas cada.
- `supabase/migrations`: 31 migrations (0001 a 0031).
- `scripts/ingest`: 18 arquivos. `fluig/`: dois formatos de widget (ver `app-overview.md`).

## Dados no banco de produção (consulta só leitura, 23/12)

| O quê | Quantidade |
|---|---|
| Documentos da base (`kb_documents`) / trechos (`kb_chunks`) | 2.613 / 12.894 |
| ↳ Central de Atendimento / TDN / api.fluig.com / Agent Skills (GitHub) | 770 / 1.664 / 118 / 37 |
| ↳ KCS | **0** (a ingestão `--source=kcs` nunca rodou; exige `CASES_GSA_KEY_FILE`) |
| Catálogo: REST novo / REST antigo / SOAP / SDK | 273 / 572 / 230 / 366 (1.441 com assunto) |
| Entradas do catálogo traduzidas | 795 |
| Workspaces / ambientes | 6 / 15 |
| Coletas do monitoramento guardadas | ~21 mil |
| Avaliações (`ai_feedback`) / casos de teste | 33 / **1** |
| Casos resolvidos (`support_cases`) | **0** (pipeline `npm run casos` pronto, carga não feita) |
| Tokens do widget / convites | 3 / 3 |

## O que está pronto

Todas as telas do `modules.md` existem e compilam. As fontes de IA (Assistente, Diagnóstico, chat do log, Raio-X de datasets, juiz da avaliação) usam o mesmo agente do LYNN. O widget do Fluig tem dois formatos (clássico e React).

## Lacunas e pontos de atenção

- **Casos do Zendesk** (LYNN Data, view `shd_totvs_monitoriaqa_base_de_dados_do_zendesk`, o Zendesk inteiro da TOTVS):
  - Escopo: `CASE_GROUPS` (`cases/types.ts`: 6 squads do Fluig, Prime Fluig, Consultoria/Fabrica), status solved/closed, sem fundidos, de 2025 em diante (depois ampliar até 2020).
  - Relevância (`cases/relevance.ts`): só diagnóstico (erro com solução) ou orientação (dúvida com resposta técnica), escopo Fluig, confiança ≥ 0,6; pedido operacional fica fora.
  - Carga em duas fases: `npm run casos -- fila-zendesk` (uma leitura, ~80 GB; anonimiza antes de gravar a fila em `scripts/cases/saida/`) e `npm run casos -- carregar-zendesk --limite=N` (retomável; grava `support_cases`, `support_case_signals`, `support_case_refs`).
  - Fila de 01/2027: 26.193 tickets. Views sem partição cobram a coluna inteira (`tags` 50 GB, campos personalizados 119 GB, texto dos comentários 69 GB): não leia essas colunas sem necessidade.
  - GSA recusada ("Invalid JWT Signature"): compare o `private_key_id` do arquivo com as chaves ativas em `googleapis.com/service_accounts/v1/metadata/x509/<conta>`.
  - Anonimização em camadas (`cases/clean.ts`): nomes conhecidos do ticket, saudação/despedida, lista de nomes comuns (`person-names.ts`), prefixo do assunto (`cleanSubject`), metadados de ticket migrado; a IA troca nomes por `<nome>` na evidência e `isGrounded` aceita o marcador. Depois de reforçar regras: `npm run casos -- reanonimizar`. Comparação de modelos: `comparar-modelos` e `revisar --ids=` (Proxy em `assistant/lynn-proxy-core.ts`, chave `LYNN_PROXY_KEY`).
  - Regex de anonimização rodam sobre textos grandes (base64 em comentários): evite padrões com custo quadrático (ex.: `[\w]*X@`); use lookbehind para começar no início da sequência.

- **Poucos casos de teste:** só 1 avaliação virou caso de teste. O `npm run avaliar` mede pouco até a fila de avaliações ser revisada.
- **Casos resolvidos e KCS vazios:** o código do módulo `cases` e da ingestão `kcs` existe, mas não há dados. Nada na análise depende deles hoje.
- **Assistente do log:**
  - A busca automática de sinais de queda cobre só `OutOfMemoryError`.
  - Cenário descrito pelo usuário sem assinatura no log exige regra em `scenarios.ts`.
  - Como estender sem mapear cenário por cenário: `log-assistant.md`.
- **Código sem uso:**
  - `src/modules/navigation/components/module-placeholder.tsx` não é importado por ninguém.
  - Os SVGs padrão do Next em `public/` (`file`, `globe`, `next`, `vercel`, `window`) também não são usados.
  - A tabela `saved_requests` (coleções) não tem tela.
- **`.env` local** tem `ANTHROPIC_API_KEY`/`ANTHROPIC_MODEL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, que o código não lê (a IA é só o LYNN). Não estão no `.env.example`.
- **Pasta `teste hubble/`** na raiz: só subpastas vazias (`domain e host 1/2`), por isso o git não a enxerga. Não está no `.gitignore`: se alguém colocar configurações de cliente ali, elas aparecem para commit.
