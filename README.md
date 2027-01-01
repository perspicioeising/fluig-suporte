# Fluig Hubble

Ferramenta web do suporte e do desenvolvimento **TOTVS Fluig**: catálogo da documentação oficial, testes REST e SOAP, análise de server.log e de arquivos de configuração, monitoramento de ambientes e assistente de IA (LYNN) com fonte citada.

Produção: https://www.fluighubble.com.br

## Documentação

| Para quem | Onde |
|---|---|
| Quem usa o app | Ajuda dentro do app (`/ajuda`) e `docs/funcionalidades.md` |
| Guia detalhado: Análise de logs, Monitoramento e Avaliações | `docs/hubble-guia-analise-monitoramento-avaliacoes.pdf` |
| Quem configura o monitoramento automático | `docs/configuracao-monitoramento.md` |
| Regras da análise de configuração | `docs/cenarios-configuracao.md` |
| Mensagens de log citadas na base de conhecimento | `docs/mensagens-de-log-na-base.md` |
| Quem desenvolve | `AGENTS.md` e `.kiro/steering/` (visão geral, banco, segurança, UI, telas) |
| Planejamento | `docs/roadmap.md` e `docs/auditoria/` |

## Rodar localmente

```bash
cp .env.example .env   # preencha as variáveis (veja os comentários)
npm install
npm run dev            # http://localhost:3000
```

Em rede corporativa com inspeção TLS, o Node precisa de `--use-system-ca` (os scripts `ingest` e `avaliar` já usam).

## Verificação

```bash
npx next typegen   # após criar ou renomear rotas
npx tsc --noEmit
npx eslint src
npm test
npm run build
```

## Scripts

| Comando | O que faz |
|---|---|
| `npm run ingest -- --source=<fonte>` | Importa a documentação (rest-new, rest-old, sdk, tdn, central, fluig-skills, help, translate, lynn-kb, topics, all). Roda na máquina do admin, com service role |
| `npm run avaliar` | Refaz as perguntas dos casos de teste no app publicado e mede o acerto de fonte |
| `npm run build:fluig-widget` | Gera o widget `hubble_painel` (WAR) e o dataset `dsHubble.js` para o portal Fluig |

Migrations ficam em `supabase/migrations/` e são aplicadas manualmente no SQL Editor do Supabase, na ordem.
