# Hubble dentro do Fluig (widget `hubble_painel`)

O widget mostra, dentro do Fluig do cliente, o **Assistente IA**, o **analisador de logs** e o **Monitoramento** do Hubble para aquele ambiente.

## Como funciona

```
Navegador (widget hubble_painel)
   │  DatasetFactory.getDataset("dsHubble", …)        ← sem token no navegador
   ▼
Servidor do Fluig (dataset dsHubble, Rhino)
   │  fluigAPI.getAuthorizeClientService().invoke(…)  ← Cadastro de Serviços "hubble"
   │  Authorization: Bearer hbw_…                     ← Custom Authentication
   ▼
Hubble  /api/widget/v1/{monitoring | assistant | log-chat}
```

- O token vale para **um ambiente** do Hubble e pode ser revogado em **Ambientes › Widget do Hubble no Fluig**.
- O **server.log é lido no navegador** (mesmo analisador da tela de Análises); para a IA vai só o resumo da análise e os eventos ligados à pergunta, com senhas e tokens ocultados.
- O **Monitoramento** é coletado pelo Hubble com o acesso ao portal cadastrado no ambiente (somente leitura) e guardado no histórico, como na tela do Hubble.
- A IA responde só com a documentação oficial importada no Hubble e cita as fontes.

Referências oficiais usadas: TDN "Autorização para client de Serviços REST" (Custom Authentication, `invoke`, `strParams`) e as convenções do repositório oficial `totvs/fluig-agent-skills` (estrutura do widget, `SuperWidget`, i18n, Cadastro de Serviços para serviços com credencial).

## Instalação

1. **No Hubble** (owner/admin do cliente): aplique a migration `supabase/migrations/20261210000019_widget_tokens.sql`. Depois, em **Ambientes › Widget do Hubble no Fluig**, escolha o ambiente e clique em **Gerar token**. Copie o domínio e o cabeçalho mostrados (o token aparece uma vez só).
2. **No Fluig**, com um administrador: **Painel de controle › Desenvolvimento › Serviços › Adicionar**:
   - tipo **REST**, nome/código **hubble**;
   - **Domínio**: o endereço do Hubble (ex.: `https://fluig-suporte.vercel.app`);
   - **Tipo de autenticação**: **Custom**; campo Custom: `Authorization:Bearer hbw_…` (formato `Header:Valor`).
3. **Dataset**: crie o dataset customizado **dsHubble** com o conteúdo de `fluig/datasets/dsHubble.js` (pelo Fluig Studio ou pelo cadastro de datasets). Para restringir o uso a grupos, preencha `GRUPOS_PERMITIDOS`.
4. **Widget**: gere o pacote com `npm run build:fluig-widget` (cria `fluig/dist/hubble_painel.war`) e publique pelo procedimento oficial de widgets (Fluig Studio ou deploy do `.war`). Ajuste `application.fluig.version` no `application.info` se a plataforma exigir.
5. Adicione o widget **Hubble** a uma página do Fluig.

## Widgets React (mesmas telas do Hubble)

Os widgets React usam **os mesmos componentes da web**, montados num **Shadow DOM** (o CSS do portal não afeta o Hubble e vice-versa):

- **`hubble_app` (Hubble · Análises)**: abas lado a lado com Logs (explorador com busca no arquivo inteiro e nível INFO), Configurações, Diagnóstico (placar e relatório técnico), Datasets, Monitoramento e Assistente IA, mais o assistente do log (botão "Perguntar à IA", com busca no arquivo inteiro). As conversas do Assistente IA ficam neste navegador, por portal e usuário do Fluig, porque no Fluig não existe o usuário do Hubble. Os painéis fixos abrem abaixo da barra do portal (`--hubble-overlay-top`, medida na montagem). O log é lido e analisado só no navegador, em Web Workers servidos pelo próprio widget. "Baixar do servidor" usa o Controle de log do Fluig com a sessão do usuário.
- **`hubble_datasets` (Hubble · Datasets)**: só a tela Datasets.

```
fluig/widgets/<nome>/entry.tsx   tela do Hubble + moldura + checagem de administrador
fluig/adapters/*.ts              mesmos nomes e contratos das server actions do Hubble
fluig/runtime/                   fluigGet (sessão do usuário), callHubble (dsHubble), mountInShadow, link
scripts/build-fluig-widgets.mjs  empacota, compila o Tailwind e gera um .war por widget
```

- **Dados do Fluig** (datasets, código, histórico, consulta) são lidos **no navegador, com a sessão do usuário logado**. O Hubble não usa credencial guardada para isso.
- **IA e base do Hubble** passam pelo `dsHubble`, e o Hubble oculta segredos antes da IA:

  | Ação | Rota do widget | Uso |
  |---|---|---|
  | `dataset` | `/api/widget/v1/dataset-explain` | Explicar dataset |
  | `chat-log` | `/api/widget/v1/support-chat` | Assistente do log (mesmo pedido de `/api/support/chat`) |
  | `solucoes` | `/api/widget/v1/solutions` | Página oficial de cada problema |
  | `citacoes` | `/api/widget/v1/log-citations` | Linhas de log citadas na documentação |
  | `monitoramento-completo` | `/api/widget/v1/monitoring-full` | Painel do Monitoramento (histórico dos últimos 7 dias, até 1.000 coletas) |

  No pacote do widget, o `fetch("/api/support/…")` dos componentes é trocado por `fluig/runtime/hubble-fetch.ts`, que chama o `dsHubble` e devolve a resposta no formato da rota do Hubble. O chat, que no Hubble chega em streaming, vem de uma vez.
- **Não aparecem no widget:** as avaliações 👍/👎, que dependem do usuário do Hubble, e a troca de ambiente, porque o ambiente é o próprio Fluig.
- **Só administradores**: o widget confere `WCMAPI.isAdmin()`. A própria API de datasets do Fluig também exige administrador.
- O pacote React é carregado pela cola SuperWidget (`resources/js/<código>.js`) a partir do contexto do widget, com hash no nome do arquivo. Ele fica fora da lista de recursos do `application.info`, então o FreeMarker não o interpreta.
- O build troca as server actions pelos adaptadores e **falha** se sobrar alguma (`"use server"`) ou algum import de `next/*` sem substituto.

Instalação: `npm run build:fluig-widgets` gera `fluig/dist/hubble_app.war` e `fluig/dist/hubble_datasets.war`. Envie pela **Central de Componentes**, atualize o `dsHubble` com a versão deste repositório (ações novas acima) e adicione o widget a uma página.

## Observações

- **Baixar do servidor** (analisador de logs) usa o mesmo download do Controle de log do Fluig, com a sessão do usuário logado: exige administrador e não existe em todas as versões. Quando não houver, o widget pede o arquivo.
- O Monitoramento precisa do **acesso ao portal** (usuário administrador) cadastrado no ambiente do Hubble.
- Limites por token: 6 coletas do Monitoramento por minuto; 8 perguntas à IA por minuto e 300 por dia.
- Não edite `hubble_log_engine.js`: ele é gerado a partir do código do Hubble.
