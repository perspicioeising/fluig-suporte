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

Os widgets separados (`hubble_datasets`; depois logs, monitoramento e assistente) usam **os mesmos componentes React da web**, montados num **Shadow DOM** (o CSS do portal não afeta o Hubble e vice-versa).

```
fluig/widgets/<nome>/entry.tsx   tela do Hubble + moldura + checagem de administrador
fluig/adapters/*.ts              mesmos nomes e contratos das server actions do Hubble
fluig/runtime/                   fluigGet (sessão do usuário), callHubble (dsHubble), mountInShadow, link
scripts/build-fluig-widgets.mjs  empacota, compila o Tailwind e gera um .war por widget
```

- **Dados do Fluig** (datasets, código, histórico, consulta) são lidos **no navegador, com a sessão do usuário logado**. O Hubble não usa credencial guardada para isso.
- **IA** (explicar dataset) passa pelo `dsHubble` (ação `dataset` → `/api/widget/v1/dataset-explain`). O Hubble oculta segredos do código antes da IA.
- **Só administradores**: o widget confere `WCMAPI.isAdmin()`. A própria API de datasets do Fluig também exige administrador.
- O pacote React é carregado pela cola SuperWidget (`resources/js/<código>.js`) a partir do contexto do widget, com hash no nome do arquivo. Ele fica fora da lista de recursos do `application.info`, então o FreeMarker não o interpreta.
- O build troca as server actions pelos adaptadores e **falha** se sobrar alguma (`"use server"`) ou algum import de `next/*` sem substituto.

Instalação: `npm run build:fluig-widgets` gera `fluig/dist/hubble_datasets.war`. Envie pela **Central de Componentes**, atualize o `dsHubble` com a versão deste repositório (ele ganhou a ação `dataset`) e adicione o widget **Hubble · Datasets** a uma página.

## Observações

- **Baixar do servidor** (analisador de logs) usa o mesmo download do Controle de log do Fluig, com a sessão do usuário logado: exige administrador e não existe em todas as versões. Quando não houver, o widget pede o arquivo.
- O Monitoramento precisa do **acesso ao portal** (usuário administrador) cadastrado no ambiente do Hubble.
- Limites por token: 6 coletas do Monitoramento por minuto; 8 perguntas à IA por minuto e 300 por dia.
- Não edite `hubble_log_engine.js`: ele é gerado a partir do código do Hubble.
