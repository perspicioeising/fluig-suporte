/**
 * Conteúdo da página de ajuda (/ajuda). É a MESMA fonte usada para alimentar a base de
 * conhecimento do assistente (scripts/ingest, fonte "help"), então mantenha-o fiel ao
 * comportamento real do aplicativo.
 *
 * Convenção: o caractere ‵ (U+2035) representa o acento grave do Markdown, para evitar
 * conflito com template literals. Ele é convertido na saída.
 */

export type HelpGroup = "Começando" | "Módulos" | "Segurança e limites" | "Referência" | "Administração";

export type HelpSection = {
  id: string;
  group: HelpGroup;
  title: string;
  summary: string;
  body: string;
};

const md = (strings: TemplateStringsArray, ...values: unknown[]) =>
  String.raw(strings, ...values).replaceAll("‵", "`").replaceAll("\\${", "${").trim();

export const HELP_SECTIONS: HelpSection[] = [
  /* ------------------------------ Começando ------------------------------ */
  {
    id: "visao-geral",
    group: "Começando",
    title: "Visão geral",
    summary: "O que é o Fluig Hubble e como as partes se encaixam.",
    body: md`
O **Fluig Hubble** é a ferramenta do suporte TOTVS para acompanhar e investigar ambientes **TOTVS Fluig**. Ele se apoia em três frentes:

- **Monitoramento:** coleta a saúde de cada ambiente a cada 15 minutos, mesmo sem ninguém com a tela aberta (memória da JVM, disco, diretório de logs, serviços de apoio, banco, pools e licenças) e avisa no sino e no Google Chat quando algo passa do limite.
- **Análise de logs e configurações:** lê o server.log no próprio navegador e aponta reinícios, problemas conhecidos com o artigo oficial, erros sem regra e operações lentas; valida e compara standalone.xml, domain.xml, host.xml e standalone.conf.
- **Assistente de IA:** responde com base na documentação oficial (TDN, Central de Atendimento, API e SDK), citando as fontes, e conversa sobre o log analisado.

Em volta dessas frentes ficam as ferramentas de apoio do atendimento: o DevTools (solicitações e datasets direto no ambiente), o diagnóstico de erros, o catálogo das APIs REST e SOAP com o teste das chamadas e o histórico.

### Para que serve cada módulo

| Módulo | Para que serve |
|---|---|
| **Dashboard** | Ponto de partida com atalhos para os módulos. |
| **Catálogo** | Tudo sobre as APIs num lugar só. **APIs da documentação:** REST (nova e antiga), SOAP e SDK, com as abas Documentação, Código (exemplos em cURL, JavaScript, Java, JSON e XML) e Testar. O botão **Chamada livre** chama um caminho REST que não está no catálogo. |
| **Assistente IA** | Responde perguntas com base na documentação oficial importada, citando as fontes. |
| **Diagnóstico** | Analisa um erro de integração e sugere causas, validações e próximos passos. Abre pelo **Diagnosticar este erro** de uma chamada e pelo Histórico. |
| **Monitoramento** | Saúde do ambiente Fluig: healthCheck, memória da JVM, disco, logs, pools, banco, licenças e artefatos, com alertas por severidade. |
| **Análises** | Investiga o server.log (reinícios, problemas conhecidos com artigo oficial, lentidão, explorador e IA), valida e compara arquivos de configuração e gera o relatório técnico; na aba DevTools, solicitações e datasets do ambiente. |
| **Histórico** | Todas as execuções REST e SOAP do workspace, com filtros, detalhe, **Abrir no catálogo** e exclusão dos seus registros. |
| **Ambientes** (menu da conta) | Cadastro dos ambientes Fluig e das credenciais. |
| **Avaliações** | 👍/👎 nas respostas e nos artigos indicados; a equipe revisa e transforma em casos de teste. |

### Princípios que valem para o app inteiro

- **Documentação oficial como fonte.** O catálogo, a base do assistente e as regras do log e da configuração vêm de api.fluig.com, do Javadoc do SDK, do TDN e da Central de Atendimento TOTVS. O que a documentação não informa **não é inventado**: aparece como marcador ou como "informação insuficiente".
- **Nada é alterado automaticamente.** O app só executa uma chamada quando **você** clica em enviar. Métodos que alteram dados só rodam em ambientes com **Permitir métodos que alteram dados** marcado; desmarcada, a opção deixa o ambiente **somente leitura**.
- **Segredos protegidos.** As credenciais dos ambientes ficam cifradas no servidor e nunca voltam para o navegador.
`,
  },
  {
    id: "primeiros-passos",
    group: "Começando",
    title: "Primeiros passos",
    summary: "Do cadastro à primeira chamada, em 6 passos.",
    body: md`
Siga esta ordem na primeira vez. Leva poucos minutos.

1. **Crie sua conta ou entre.** Na tela inicial use e-mail e senha (mínimo de 8 caracteres, com ao menos uma letra e um número). Dependendo da configuração, você receberá um e-mail de confirmação. Quem é de um time TOTVS ou de um cliente entra pelo **link de convite** do workspace (ou pelo convite por e-mail). Sem convite, e-mails de fora da TOTVS ganham um **workspace pessoal**, onde a pessoa é a proprietária; e-mails da TOTVS entram sem workspace e pedem o link ao admin do time.
2. **Cadastre um ambiente** em **Ambientes** (menu do avatar). Informe um nome (por exemplo "QA"), a URL base (por exemplo ‵https://meu-ambiente.fluig.com‵) e o tipo de autenticação. Veja [Ambientes e credenciais](#ambientes-credenciais) para escolher o tipo certo.
3. **Cadastre as credenciais** do ambiente (no cartão do ambiente, abra "Credenciais"). Elas são cifradas e nunca mais exibidas.
4. **Explore o catálogo** em **Catálogo**. Busque por um método (ex.: ‵getAvailableDatasets‵), serviço (‵ECMDatasetService‵) ou caminho.
5. Abra uma entrada: no detalhe você **vê a documentação**, **gera código** (aba Código) e **testa a chamada** (aba Testar), tudo no mesmo lugar. **Pedir ajuda ao assistente** e o botão flutuante **Perguntar à IA** (canto inferior direito) abrem o assistente num painel lateral, sem sair da API. O botão **–** ou **Esc** minimiza o painel sem perder a conversa; o **X** fecha e a próxima conversa começa do zero.
6. **Execute uma chamada de leitura (GET)** na aba **Testar** do catálogo para confirmar que o ambiente e as credenciais estão corretos antes de qualquer outra coisa.

> **Dica:** se a primeira chamada falhar, use **Diagnosticar este erro** na própria resposta. A seção [Problemas comuns](#problemas-comuns) também cobre os casos mais frequentes.
`,
  },
  {
    id: "ambientes-credenciais",
    group: "Começando",
    title: "Ambientes e credenciais",
    summary: "Como cadastrar ambientes Fluig, escolher a autenticação e cadastrar o aplicativo OAuth.",
    body: md`
Um **ambiente** é uma instalação do Fluig que você quer acessar (produção, homologação, QA...). Tudo que executa chamadas (aba Testar, Chamada livre e importação de WSDL, todos no Catálogo) usa um ambiente cadastrado.

### Campos do ambiente

| Campo | O que significa |
|---|---|
| **Nome** | Identifica o ambiente nas telas. Único por workspace. É gravado em maiúsculas, para a lista seguir um padrão. |
| **Tipo do ambiente** | **Cliente** (Fluig de um cliente) ou **Teste TOTVS** (ambiente de teste do time; padrão). A lista mostra a etiqueta **Cliente** e o filtro separa os dois. |
| **URL base** | Só o endereço do servidor (e o contexto, se houver). Ex.: ‵https://200qa.fluig.io‵. Sem barra final, sem usuário/senha na URL, sem query string. |
| **Autenticação** | Como o app se identifica no Fluig. Veja abaixo. |
| **Ambiente ativo** | Ambientes inativos não executam chamadas. |
| **Permitir métodos que alteram dados** | Libera POST, PUT, PATCH e DELETE (e operações SOAP que não são consultas). **Já vem marcado no cadastro**; desmarque para deixar o ambiente somente leitura (GET, HEAD, OPTIONS e consultas SOAP). |

**Regras da URL base:** precisa começar com ‵https://‵ quando o ambiente usa qualquer autenticação (credenciais não trafegam em texto aberto). Endereços internos (‵localhost‵, ‵*.local‵, ‵*.internal‵, IPs privados) são recusados.

### Qual autenticação escolher

| Uso | Autenticação | Observação |
|---|---|---|
| **API REST pública** (Testar e Código do catálogo, Chamada livre) | **OAuth 1.0a** | É o protocolo documentado para a API pública do Fluig. Exige consumer key/secret e access token/secret. |
| **Web Services SOAP** (aba Testar dos métodos SOAP) | **Basic** ou o **acesso ao portal** de um ambiente OAuth | Os métodos SOAP do Fluig recebem usuário e senha como parâmetros; o app preenche isso no servidor. |
| Outros serviços | Bearer, Header personalizado ou Sem autenticação | Para APIs que não são do Fluig ou usam token/header próprio. |

**Recomendação prática:** cadastre **um ambiente por servidor** com **OAuth 1.0a** (API REST) e, no mesmo ambiente, o **acesso ao portal** (usuário e senha de administrador, em Ambientes › Credenciais). O acesso ao portal é usado por Monitoramento, DevTools e SOAP, que OAuth não abre. Assim o mesmo ambiente serve para tudo. Se você já tem um segundo cadastro Basic do mesmo servidor, use **Copiar acesso ao portal** no ambiente OAuth (a cópia é feita no servidor) e, se quiser, desative o Basic. Trocar o tipo de autenticação de um ambiente **apaga as credenciais atuais**, mas não o acesso ao portal.

### Ambiente selecionado (cabeçalho)

O ambiente de trabalho é escolhido **uma vez, no cabeçalho**, e vale para todas as telas: Monitoramento, DevTools e o Catálogo (Testar, Código e Chamada livre). O seletor abre pelo clique ou por **Ctrl+E** (setas e Enter escolhem, Esc fecha) e tem:

- **Busca** por nome, endereço ou workspace, com o trecho encontrado destacado, e os filtros rápidos **Todos**, **Favoritos**, **Com alerta**, **Clientes** e **Testes TOTVS**.
- **Favoritos** (estrela) e **recentes** no topo; o restante agrupado por workspace.
- A situação da última coleta (bolinha) e avisos só quando falta algo: **sem credencial** ou **sem portal**.
- Os ambientes que não servem para a tela atual ficam esmaecidos, com o motivo (por exemplo, no Monitoramento, "Sem acesso ao portal").
- Ações rápidas ao passar o mouse: abrir o **Monitoramento** do ambiente, abrir a tela atual com ele **em nova aba** e, para owner e admin, **editar** o ambiente. O Monitoramento usa direto o ambiente do cabeçalho; as demais telas mostram o ambiente em uso com o botão **Trocar**. Um link com ‵?env=‵ abre no ambiente do link. Se o ambiente não serve para a tela (por exemplo, sem acesso ao portal no Monitoramento), a tela avisa e oferece trocar.

### Credenciais por tipo

- **Basic:** usuário, senha e, opcionalmente, a **empresa (tenant)**. Preencha a empresa só em Fluig com várias empresas (comum no 1.8): é o número que aparece no endereço do portal, como o 2 em /portal/p/2/home. Sem ele, esses servidores respondem "Empresa não encontrada" ao login do Monitoramento e do DevTools.
- **Bearer:** o token.
- **Header personalizado:** nome e valor do header.
- **OAuth 1.0a:** consumer key, consumer secret, access token (opcional) e token secret (opcional).

As credenciais são **cifradas no servidor** e a tela mostra apenas "credenciais cadastradas". Para trocar, use **Substituir credenciais**; para apagar, **Remover credenciais**.

### Como obter as credenciais OAuth 1.0a no Fluig

Segundo a documentação oficial, o aplicativo precisa estar cadastrado no Fluig:

1. Acesse o **Painel de controle**, localize o agrupador **Parâmetros técnicos** e abra **Oauth Provider**. Clique em **Adicionar** e preencha: código (ex.: 01), OAuth Provider (ex.: WCM), descrição, as URLs ‵/portal/api/rest/oauth/access_token‵, ‵/portal/api/rest/oauth/request_token‵ e ‵/portal/api/rest/oauth/authorize‵, método de requisição **GET** e método de assinatura **HMAC-SHA**.
2. Volte ao Painel de controle e abra **Oauth application**. Clique em **Adicionar** e informe **Consumer Key**, **Consumer Secret** e o provedor cadastrado no passo anterior.
3. Para o app agir em nome próprio, use a ação **Usuário Aplicativo** na tela do aplicativo: ela gera o **access token** e o **token secret** exclusivos. Se o Fluig usa **TOTVS Identity**, o usuário aplicativo é obrigatório.

Depois digite os quatro valores direto na tela de credenciais do ambiente (não os envie por chat ou e-mail).

> **Observação do Studio (não vem da documentação oficial):** em um ambiente de teste multi-tenant, chamadas à API REST com Basic responderam ‵tenantNotSelected‵; com OAuth 1.0a o tenant foi identificado e as chamadas funcionaram. O tenant é resolvido pela identidade OAuth, não por header nem pela URL.
`,
  },

  /* -------------------------------- Módulos ------------------------------- */
  {
    id: "dashboard",
    group: "Módulos",
    title: "Dashboard",
    summary: "Visão geral e atalhos.",
    body: md`
O **Dashboard** é a tela inicial depois do login. Ele mostra:

- **Contadores:** ambientes cadastrados e os números do dia. Cada contador leva ao módulo correspondente.
- **Últimas requisições:** as 5 execuções mais recentes (método, status, caminho e horário).
- **Últimos diagnósticos:** os 5 mais recentes; clique para abrir o resultado.
- **Atalhos para todos os módulos.**

Use-o para navegar; as ações acontecem nos módulos.

A barra lateral dá acesso às quatro áreas de trabalho: **Início**, **Catálogo**, **Análises** (logs, configurações, diagnóstico e DevTools) e **Monitoramento**. **Ambientes** e **Ajuda** ficam no menu do avatar, no canto superior direito. Testar, gerar código, o Assistente IA e o Diagnóstico ficam **no detalhe de cada API** (em **Catálogo**); a **Chamada livre** abre pelo botão ao lado da busca do Catálogo. A paleta **Ctrl+K** busca telas, APIs do catálogo e erros do log analisado. Os endereços antigos do API Tester (‵/tester‵), do Laboratório SOAP (‵/soap‵) e do Construtor (‵/construtor‵) abrem o Catálogo.
`,
  },
  {
    id: "catalogo",
    group: "Módulos",
    title: "Catálogo de APIs",
    summary: "Pesquisar e entender APIs REST, SOAP e SDK.",
    body: md`
O catálogo reúne entradas importadas da documentação oficial. Cada entrada mostra descrição, parâmetros de entrada e saída, exemplos, compatibilidade e o **link para a fonte oficial**.

### Tipos de entrada

| Tipo | Origem | Como a entrada aparece |
|---|---|---|
| **REST (novo)** | Swagger publicado em api.fluig.com/latest | Método HTTP, caminho completo (ex.: ‵/content-management/api/v2/...‵), parâmetros e respostas. |
| **REST (antigo)** | Páginas de api.fluig.com/old | Método HTTP e caminho **sem** o prefixo da API pública; exemplos de corpo quando a documentação traz. |
| **SOAP** | Documentação dos Web Services (TDN) | Nome ‵Serviço.método‵ e a assinatura do método no lugar do caminho. |
| **SDK** | Javadoc do SDK | Nome ‵Serviço.método‵ e a assinatura Java. |

### Como pesquisar

1. Digite parte do nome, do caminho ou da descrição. A lista **atualiza enquanto você digita** e **não diferencia maiúsculas de minúsculas** (‵datasets‵, ‵Datasets‵ e ‵DATASETS‵ trazem o mesmo resultado). Com várias palavras, todas precisam aparecer, em qualquer ordem.
2. Refine pelos filtros: **tipo** (REST novo/antigo, SOAP, SDK), **método HTTP** (GET, POST, PUT, PATCH, DELETE), **assunto** (Documentos, Usuários, Processos, Formulários, Datasets e outros) e **grupo** (a API, o serviço ou a classe oficial; escolha o tipo primeiro).
3. Use **Limpar** para zerar a busca e os filtros.
4. Clique em uma entrada para ver o detalhe. A lista é paginada (20 por página).
> O **assunto** é uma classificação do próprio Studio, feita a partir do nome, do caminho e dos grupos oficiais da entrada, só para facilitar a navegação. Não vem da documentação oficial e uma entrada pode ter mais de um assunto.

### Caminho que não está no catálogo

O botão **Chamada livre**, ao lado da busca, abre o testador com o método e o caminho livres, para serviços customizados ou APIs que ainda não foram importadas. Se você buscar um caminho começando com ‵/‵ e ele não estiver documentado, a lista oferece **Chamar este caminho**. Veja [Chamada livre](#api-tester).

### No detalhe da entrada — tudo no mesmo lugar

O detalhe é dividido em duas colunas. À **esquerda**, a API em três abas; à **direita**, um painel de **assistência** que entende a API aberta.

**Coluna da API (esquerda):**

- **Documentação** — descrição, parâmetros de entrada e saída, exemplos e compatibilidade.
- **Testar** (entradas REST) — o teste da chamada, com os mesmos recursos da Chamada livre: seções de **Parâmetros de query**, **Headers** e **Corpo** (com tipo JSON/XML/texto/formulário), onde você pode adicionar itens à vontade. Os parâmetros **obrigatórios** da documentação já vêm listados e marcados com ‵*‵. Escolha o ambiente e clique em **Executar**; a resposta aparece ali mesmo. No **REST antigo** o prefixo ‵/api/public‵ é aplicado automaticamente. A resposta tem **Copiar resposta** e continua lá se você trocar de aba. Para um caminho fora do catálogo, use a **Chamada livre**.
- **Código** — gera exemplos em cURL, JavaScript, Java, JSON e XML/SOAP a partir da entrada. **Testar com estes valores** leva o que você preencheu para a aba Testar.

**Painel de assistência (direita), recolhível:**

- **Assistente** — chat já contextualizado na API aberta (sugestões como “Como uso este método?”). As respostas citam a documentação oficial.
- **Diagnóstico** — analisa um erro. Se um teste na aba **Testar** falhar, aparece **Diagnosticar este erro**: o painel abre o Diagnóstico já com o resumo da resposta preenchido.

Fora das colunas: **Fonte oficial** abre a página de origem.
- Algumas entradas SOAP trazem uma **nota de compatibilidade** quando a própria documentação do TDN é inconsistente (por exemplo, nome da linha diferente do nome da assinatura). Nesses casos, confirme no WSDL do seu ambiente.
- Entradas **depreciadas** são marcadas.
`,
  },
  {
    id: "construtor",
    group: "Módulos",
    title: "Código (exemplos de integração)",
    summary: "A aba Código do catálogo: exemplos para REST, SOAP e SDK.",
    body: md`
A aba **Código**, no detalhe de cada entrada do catálogo, gera exemplos prontos a partir da documentação (ela substituiu o antigo Construtor). **Ela usa apenas o que a documentação informa**; o que não é documentado fica como marcador para você preencher.

### Passo a passo

1. No **Catálogo**, abra uma entrada e escolha a aba **Código**.
2. Escolha o **ambiente** no seletor. Ele define a URL base do código. Sem ambiente, o código usa o marcador ‵https://SEU_FLUIG‵. **Credenciais reais nunca entram no código.**
3. Preencha os **valores do exemplo** (parâmetros de caminho, query, corpo ou argumentos). O código muda conforme você digita.
4. Use as abas para escolher a linguagem e **Copiar**.
5. Em entradas REST, **Testar com estes valores** abre a aba **Testar** da mesma API com os valores de caminho, os parâmetros de query, os headers e o corpo que você preencheu. Os parâmetros **obrigatórios** segundo a documentação aparecem primeiro e marcados com ‵*‵; os opcionais ficam recolhidos em “Parâmetros opcionais”. Na aba Testar, parâmetros obrigatórios vazios geram um aviso e marcadores ‵{param}‵ não resolvidos bloqueiam o envio.

### O que é gerado

| Tipo | Abas | Detalhes |
|---|---|---|
| **REST** | cURL, JavaScript, Java, JSON | OAuth 1.0a embutido no JavaScript (Node 18+) e no Java (11+), sem bibliotecas de terceiros. No cURL a assinatura aparece como marcador, porque ela muda a cada chamada. |
| **SOAP** | XML (envelope), cURL, JavaScript, Java | Com o **WSDL importado**, usa endpoint, namespace e SOAPAction exatos. Sem WSDL, usa só os dados do catálogo e deixa ‵NAMESPACE_DO_WSDL‵ e a SOAPAction vazia. |
| **SDK** | Java, JavaScript (evento customizado) | Usa a assinatura real do Javadoc e o método de acesso correto da classe ‵FluigAPI‵. |

### Cuidados

- Troque os marcadores (‵SUA_CONSUMER_KEY‵, ‵SEU_USUARIO‵, ‵SUA_SENHA‵...) pelos valores reais **no seu ambiente de desenvolvimento**, nunca em repositórios públicos.
- Tipos de domínio do SDK (por exemplo ‵UserVO‵) aparecem como objetos a preencher; o pacote exato está no Javadoc.
- **Testar com estes valores** só leva os valores para a aba Testar; a chamada acontece quando você clica em **Executar** lá, com as regras de segurança do app.
- **Pedir ajuda ao assistente** abre o chat com a pergunta já escrita (ela não é enviada sozinha).
`,
  },
  {
    id: "api-tester",
    group: "Módulos",
    title: "Chamada livre",
    summary: "Chamar um caminho REST que não está no catálogo (antigo API Tester).",
    body: md`
A **Chamada livre** serve para um caminho REST que **não está no catálogo**: serviços REST customizados do cliente, endpoints de widgets ou APIs mais novas que ainda não foram importadas. Abra pelo botão **Chamada livre** ao lado da busca do Catálogo, ou busque um caminho começando com ‵/‵ e use **Chamar este caminho** quando ele não estiver documentado. Para uma API da documentação, use a aba **Testar** da própria API, que já traz os parâmetros. O endereço antigo do API Tester (‵/tester‵) abre esta tela.

É o mesmo testador da aba Testar, com o método e o caminho livres:

1. Escolha o **método** (GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS) e informe o **caminho** relativo ao ambiente do cabeçalho, começando com uma única barra. Ex.: ‵/api/public/2.0/users/getCurrent‵.
2. Adicione **parâmetros de query**, **headers** e o **corpo** (JSON, XML, texto, formulário ou multipart com arquivo).
3. Clique em **Executar**. A resposta mostra status, tempo, tamanho, corpo e headers, com **Copiar resposta** e **Diagnosticar este erro** quando há erro.

Marcadores ‵{param}‵ no caminho bloqueiam o envio até serem trocados pelo valor. Toda chamada fica no **Histórico**, de onde **Abrir no catálogo** traz a chamada de volta para cá.

### Regras de segurança

- **Escrita só com liberação no ambiente:** POST, PUT, PATCH e DELETE só funcionam em ambientes com "Permitir métodos que alteram dados" ligado.
- O caminho **não pode sair da URL base** do ambiente (caminhos como ‵//outro-host‵ são recusados).
- Destinos internos e redirecionamentos não são seguidos. O tempo limite é de **30 segundos** por chamada.
- O servidor lê até 2 MB da resposta e envia até 1 MB para a tela.

### Dicas

- Prefira testar com **GET** antes de qualquer outra coisa.
- Se uma rota demora e dá timeout, use filtros ou paginação (parâmetros de query) para reduzir o volume.
- O Fluig pode responder **403** quando o usuário do aplicativo OAuth não tem permissão naquela rota; isso não indica erro no app.
`,
  },
  {
    id: "soap",
    group: "Módulos",
    title: "Testar Web Services SOAP",
    summary: "A aba Testar dos métodos SOAP: importar o WSDL, montar o envelope e enviar.",
    body: md`
Os métodos SOAP do catálogo (‵Serviço.método‵) são testados na aba **Testar** da própria API. O teste usa o **WSDL** do serviço, que traz endpoint, namespace e SOAPAction exatos. O endereço antigo do Laboratório SOAP (‵/soap‵) abre o Catálogo filtrado em SOAP.

### Quando o WSDL ainda não foi importado

A aba **Testar** oferece importar o WSDL do serviço ali mesmo:

- **Do ambiente (recomendado):** o app baixa ‵/webdesk/<Serviço>?wsdl‵ do ambiente do cabeçalho.
- **Por arquivo:** envie um ‵.wsdl‵ ou ‵.xml‵ de até 2 MB. Se o WSDL referenciar arquivos externos (import/include), o upload **não os baixa**; nesse caso importe pelo ambiente.

Importar de novo um WSDL com o mesmo nome **substitui** o anterior.

### Testando

1. Veja a **SOAPAction** e o **endpoint**. Em **Estrutura dos parâmetros**, a entrada e a saída mostram cada elemento, o tipo e se é obrigatório.
2. Edite o **envelope**. Use **Formatar** para indentar e **Restaurar exemplo** para voltar ao gerado.
3. Clique em **Enviar**. A resposta aparece formatada, com **Copiar resposta**; um **SOAP Fault** é mostrado em destaque, com código e mensagem.
4. Para o código em cURL, JavaScript ou Java, use a aba **Código**.

### Usuário e senha sem expor a senha

Os métodos SOAP do Fluig recebem usuário e senha como parâmetros. O envelope gerado traz os marcadores ‵{{ENV_USERNAME}}‵ e ‵{{ENV_PASSWORD}}‵. **No servidor**, ao enviar, o app os troca pelo usuário e senha do ambiente: as credenciais **Basic**, ou, em ambiente OAuth, o **acesso ao portal** cadastrado no mesmo ambiente. A senha nunca chega ao navegador nem ao histórico. Assim, **um único ambiente OAuth com acesso ao portal** testa REST e SOAP sem trocar de ambiente.

### Quando uma operação é bloqueada

SOAP usa sempre POST, então o app decide pelo **nome**: operações cujo nome começa com ‵get‵, ‵find‵, ‵list‵, ‵search‵, ‵is‵, ‵has‵, ‵count‵, ‵read‵, ‵query‵, ‵retrieve‵, ‵load‵, ‵validate‵, ‵check‵, ‵exists‵, ‵fetch‵, ‵download‵ ou ‵calculate‵ são tratadas como **consulta**. Qualquer outra (por exemplo ‵create...‵, ‵update...‵, ‵delete...‵) só roda em ambientes com **escrita liberada**. O servidor confere tanto o elemento do Body quanto a SOAPAction.

O tempo limite de uma chamada SOAP é de **45 segundos**.
`,
  },
  {
    id: "assistente",
    group: "Módulos",
    title: "Assistente IA",
    summary: "Perguntar sobre APIs e integrações com respostas fundamentadas e fontes citadas.",
    body: md`
O assistente responde perguntas sobre APIs REST, SOAP, SDK, autenticação e também sobre **como usar este aplicativo**, sempre com base nos documentos importados.

### Como ele funciona

1. Você faz uma pergunta.
2. O app busca na base de conhecimento os trechos mais relevantes (até 8), de duas formas ao mesmo tempo: por **palavras-chave** e por **significado** (busca semântica na base do Fluig Hubble no LYNN). A busca por significado acha a resposta mesmo quando a pergunta usa outras palavras ("como pego o usuário logado?" encontra ‵/users/getCurrent‵). Se você citar um nome exato de método ou serviço, a entrada correspondente do catálogo entra com prioridade. Se a busca semântica falhar ou demorar, a resposta segue só com as palavras-chave.
3. O agente de IA do **LYNN** (TOTVS) responde **apenas com esses trechos** e cita as fontes como **[1]**, **[2]** (os números são links para a página oficial). A resposta chega inteira de uma vez, depois de alguns segundos.
4. Abaixo da resposta, **Fontes consultadas** lista os trechos usados, com as citadas destacadas e o link **ver no catálogo**.

### Quando faltar informação

Se os documentos não cobrem a pergunta, o assistente diz "**Não encontrei informação suficiente...**", informa o que conseguiu confirmar e indica onde verificar (WSDL ou Swagger do ambiente). Se nenhum trecho for encontrado, ele **nem chama o modelo**. Isso é proposital: é melhor admitir a lacuna do que inventar.

### Como perguntar melhor

- Use nomes exatos: ‵ECMDatasetService‵, ‵getAvailableDatasets‵, ‵/api/public/2.0/users/getCurrent‵.
- Diga o contexto: "em SOAP", "na API pública REST", "em um evento de workflow".
- Para código, informe a linguagem e o que você quer fazer.
- Para continuar um assunto, mantenha a mesma conversa (o assistente considera as últimas mensagens).

### Conversas e limites

- As conversas ficam salvas por usuário e podem ser excluídas. A lista lateral mostra **todas**: carrega 100 por vez e o restante ao rolar (ou em **Carregar mais**), com o total no rodapé, grupos por Hoje, Ontem, Últimos 7 dias e por mês, e busca pelo título que procura também nas conversas ainda não carregadas.
- **Copiar** copia a resposta **sem** as marcas de citação ([1], [1, 3]), pronta para colar no ticket; código e links continuam.
- 👍/👎 em cada resposta ajudam a equipe a corrigir a base (veja **Avaliações e qualidade das respostas**).
- Até **4.000 caracteres** por pergunta, **8 perguntas por minuto** e **300 por dia** por usuário.
- Passou do limite? **Nada é cortado**: o aviso mostra o tamanho e o envio fica bloqueado até você encurtar. **Stack trace grande colado é condensado** na hora: saem as linhas do servidor de aplicação (JBoss, Undertow, reflexão) e ficam o erro, todas as linhas **Caused by:** e as linhas do Fluig e dos seus scripts. Um aviso diz quantas linhas foram omitidas.
- Todas as chamadas de IA do app dividem a mesma chave do LYNN: no máximo **18 por minuto** somando todos os usuários (o plano de desenvolvimento do LYNN aceita 20). Acima disso aparece "limite de requisições do LYNN"; aguarde um minuto.
- **Parar** cancela a resposta em andamento.

### O que ele não faz

Ele **não executa chamadas**, não acessa os seus ambientes e não altera nada. Ele também pode errar: confira as fontes citadas antes de aplicar em produção.
`,
  },
  {
    id: "diagnostico",
    group: "Módulos",
    title: "Diagnóstico de erros",
    summary: "Analisar um erro de integração e receber causas prováveis, validações e próximos passos.",
    body: md`
O diagnóstico ajuda a investigar um erro: HTTP 401/403, problemas de autenticação, timeout, falhas de Web Services SOAP, JSON ou XML inválido, falhas do SDK e problemas de rede/TLS.

### Como usar

1. No detalhe de uma API do catálogo, abra o painel do assistente (**Perguntar à IA**) na aba **Diagnóstico** e cole o erro (mensagem, corpo da resposta, SOAP Fault, stack trace). A tela de Diagnóstico completa abre pelo **Diagnosticar** do Histórico ou de uma resposta.
2. Opcional: escolha o **tipo de problema** (ou deixe "Detectar automaticamente"), o **ambiente** e uma **requisição do histórico** para anexar como evidência.
3. Clique em **Diagnosticar**.

O caminho mais curto: depois de uma chamada com erro no catálogo (aba Testar ou Chamada livre), clique em **Diagnosticar este erro**; a requisição já vem anexada.

### O que acontece com o seu texto

Antes de qualquer análise, o servidor **oculta segredos**: cabeçalhos Authorization, senhas, tokens, assinaturas OAuth, cookies e JWTs. O resultado informa quantos valores foram ocultados. O texto já ocultado é o que fica salvo.

### O resultado

O diagnóstico segue sempre a mesma estrutura:

| Seção | Conteúdo |
|---|---|
| **Resumo do problema** | O que aconteceu, só com base nas evidências. |
| **Evidências disponíveis** | Fatos observados no erro, no histórico e no ambiente. |
| **Causas prováveis** | Em ordem, cada uma com **confiança** (Alta, Média ou Baixa), a evidência ou fonte [n] que a sustenta e a marca "(hipótese)" quando não há sustentação direta. |
| **Validações recomendadas** | Passos verificáveis, priorizando os de leitura. |
| **Próximos passos** | O que fazer em seguida. |
| **Limites deste diagnóstico** | O que não dá para concluir e quais dados coletar. |

Acima do resultado aparecem os **sinais detectados** automaticamente (por exemplo "HTTP 403 Forbidden" ou "SOAP Fault"). Se o texto for muito curto e sem nenhum sinal (por exemplo, "deu erro, não sei por quê") ou se nenhum trecho da documentação corresponder ao erro, o app **não usa o modelo**: entrega apenas os fatos identificados, orientações gerais e o que você pode coletar para um diagnóstico melhor.

### Limites

Até **20.000 caracteres** por diagnóstico, **5 por minuto** e **100 por dia** por usuário. Os diagnósticos ficam salvos na lista à esquerda e podem ser excluídos.
`,
  },
  {
    id: "casos-resolvidos",
    group: "Módulos",
    title: "Casos resolvidos do suporte",
    summary: "Tickets já resolvidos pelo suporte do Fluig usados como experiência do time no Assistente e na análise do log.",
    body: md`
Além da documentação oficial, o Fluig Hubble consulta **casos resolvidos**: tickets do Zendesk já encerrados pelos grupos de atendimento do Fluig (squads, Prime Fluig e Consultoria/Fábrica), de 2025 em diante.

### O que entra

Só entra o caso que ajuda a diagnosticar ou a orientar:

- **erro** com a solução registrada no ticket (e a causa, quando confirmada);
- **dúvida** de uso, configuração, instalação ou desenvolvimento com uma resposta técnica que serve a outros clientes.

Pedidos operacionais (renomear ambiente, enviar arquivo, aplicar patch a pedido, liberar acesso), tickets sem solução explícita e problemas fora do Fluig ficam de fora. Cada campo do caso (problema, causa, solução, resposta) só é aceito com o trecho do ticket que o sustenta.

### Privacidade

Nomes, e-mails, telefones, CPF, CNPJ, endereços, IPs e números de ambiente são retirados **antes** de o texto ir para a IA. O Fluig Hubble não guarda o texto do ticket, só o caso extraído. O número do ticket aparece apenas para a equipe da plataforma e para workspaces do tipo time.

### Onde aparecem

- **Análises › Logs:** o cartão **Casos resolvidos parecidos** lista os tickets com uma linha de erro **específica** igual à do log. Todos os padrões do arquivo são comparados, pela primeira linha do erro e pelas linhas **Caused by:** (a causa raiz). Cada caso mostra a linha que o ligou ao log.
  - Para não trazer ruído, vale só o **trecho em comum** entre o log e o ticket (quando a mensagem do log está dentro de uma linha maior do ticket, conta só a parte igual). Esse trecho liga um caso quando: tem texto que descreve o erro (não só o nome da exceção, como NullPointerException), o caso **trata** dele (aparece no título, no problema ou na causa), a maioria dos tickets que o contêm trata dele (um aviso colado de passagem em vários tickets, como "response already commited", não conta) e ele não ligaria 5 casos ou mais (sintoma genérico, como "Ops, algo deu errado!", que a tela mostra para qualquer erro). Tickets repetidos, como o original e a cópia migrada, aparecem uma vez.
  - Por isso, muitos logs mostram poucos casos ou nenhum: é melhor do que mostrar um caso que não tem a ver com o problema.
- **Chat do log e Assistente IA:** os casos entram como fontes do tipo **Caso resolvido**, depois da documentação oficial.

Um caso resolvido **não é documentação oficial**: a resposta o marca como "(Orientação do time de suporte Fluig.)". Quando ele divergir de um artigo oficial, vale o artigo.
`,
  },
  {
    id: "analise",
    group: "Módulos",
    title: "Análises: logs e configurações",
    summary: "Investigar o server.log e os arquivos de configuração do Fluig: indisponibilidade, problemas conhecidos com artigo oficial, lentidão, validação e comparação de configurações e relatório técnico.",
    body: md`
A tela **Análises** reúne, em quatro abas, a investigação de um atendimento: **Logs** (server.log), **Configurações** (standalone.xml, domain.xml, host.xml, standalone.conf e standalone.conf.bat), **Diagnóstico** (placar, correlações e relatório) e **DevTools** (solicitações e datasets do ambiente, veja a seção DevTools).

> **O arquivo nunca sai do seu navegador.** O server.log e os arquivos de configuração são lidos **localmente**, em paralelo, então arquivos de vários GB funcionam (testado com 13,5 GB). Só um resumo agregado (sem o log bruto e com segredos ocultos) vai à IA, quando você pergunta.

### Aba Logs: enviar o arquivo

Arraste o **server.log** ou selecione o arquivo. Se o ambiente do cabeçalho tem acesso ao portal, use **Baixar do ambiente**: o Fluig Hubble pede ao Fluig o mesmo arquivo do *Painel de controle › Segurança e acesso › Controle de log* (log completo, em zip), repassa sem gravar e o navegador descompacta e analisa. Exige usuário administrador no portal, fica na auditoria e tem limite de 6 a cada 10 minutos. Logs com linhas só com a hora (rotação diária do WildFly) usam a data do nome do arquivo, e a tela avisa "data deduzida".

No topo ficam o arquivo, o total de eventos, o período e quatro **KPIs clicáveis**: Erros e Avisos (abrem o Explorador filtrado, com mini gráfico), Reinícios e Problemas conhecidos (abrem a Visão geral expandida).

### Visão geral

- **Leitura rápida:** uma frase com a situação ("Há problemas graves neste log", "Há pontos de atenção" ou "Nenhum problema conhecido nem reinício") e a lista **Por onde começar**: reinícios e crash loop, os três problemas conhecidos mais graves, a operação mais lenta e o erro sem regra mais frequente, cada um com atalho. Mostra também quantos % dos erros alguma regra reconheceu.
- Abaixo, cartões **recolhidos** que já mostram a gravidade no título (ex.: "4 média · 1 baixa", "possível crash loop"); **Expandir todos** abre tudo.
- **Disponibilidade e reinícios:** cada subida do serviço (marco "up and running" / WildFly started), com o tempo fora do ar quando há parada antes e a causa provável (OutOfMemory, FATAL, parada registrada, queda abrupta, falha na subida por banco, porta ou update). Vários reinícios em pouco tempo = **possível crash loop**.
- **Problemas conhecidos:** padrões do catálogo (banco, Solr que caiu ou que recusou a indexação, memória, portas, updates, eventos e datasets customizados, templates, e-mail, LDAP, token, fuso horário, sincronização de dataset presa, permissões de dataset e de API, Identity 401, formulário em branco e outros). Cada um tem gravidade, contagem, primeira linha, trecho, **Como investigar** e o **artigo oficial**, com a pergunta "Este artigo resolveu?". Na mesma lista entram as mensagens **Documentadas**: linhas do log iguais a mensagens que algum artigo do TDN ou da Central cita (com prefixo de log ou citadas soltas, como "é recebido a mensagem: ...") e que nenhuma regra ainda cobre, com o artigo ao lado.
- **Erros sem regra conhecida:** o que nenhuma regra reconheceu, do mais frequente para o menos, com atalho para o Explorador. As linhas do JSChronos não entram aqui (já estão em Operações lentas).
- **Operações lentas (JSChronos):** conta como lenta o que "executou por" mais de **30 segundos** e o que "já está sendo executado" (ainda rodando). Datasets e customizações que terminaram entre 5 e 30 segundos aparecem à parte, em **Atenção**, sem contar como lentas. A lista vai da mais lenta para a menos, com datasets, processos e threads envolvidos, "thread presa" quando segue em execução há mais de 1 hora, e o artigo **Como avaliar lentidão em Datasets avançados** quando a operação envolve dataset.

### Produtos de parceiros

Datasets com o prefixo ‵ds_dpf‵ são do **Admissão Digital**, solução da parceira **Digite** construída sobre o Fluig (Fluig personalizado). Quando aparecem no log, a Visão geral avisa, as operações lentas mostram a etiqueta **Admissão Digital · Digite**, o relatório técnico e a IA do log informam o produto, e o DevTools avisa ao consultar um desses datasets.

### Explorador de eventos

Erros e avisos com detalhe: de cada padrão ficam as primeiras 15 e as últimas 5 ocorrências (avisos: 6 e 5), e todas as linhas ficam indexadas para abrir qualquer ocorrência. As contagens (×) são do arquivo inteiro; com período selecionado são exatas, com busca por texto aparecem como aproximadas (≈).

- **Histograma** colorido por nível, com marcas de reinício; arraste para filtrar o intervalo.
- **Agrupar por padrão:** mensagens equivalentes ficam juntas. Números, datas, ids e **URLs** são normalizados, então o mesmo erro com parâmetros diferentes na URL vira um padrão só.
- **Detalhe** ao lado, fixo ao rolar: mensagem (as muito longas vêm recolhidas, com "Ver mensagem completa"), stack trace, **Ver contexto** (linhas antes e depois, lidas do arquivo) e **Copiar para ticket**.
- **Atalhos:** / busca, j/k navegam, e só erros, g agrupa, Esc fecha.
- **Busca em todas as linhas:** ao buscar, a lista passa a vir do arquivo inteiro, em todos os níveis (INFO inclusive), sem diferenciar maiúsculas nem acentos: padrões com a contagem exata no modo Agrupado, ou as linhas no modo Linha a linha. Os níveis mostram quantas linhas de cada (Todos, Erros, Avisos, Info) e filtram o resultado; as categorias e o período também valem. Clique numa linha para abrir o evento no detalhe, com contexto, cópia para ticket e as outras ocorrências do padrão. Serve para número de solicitação, mensagem de evento (ex.: "Atividade de serviço executada com falha", que o Fluig grava em INFO) e qualquer texto.
- **Info:** sem busca, o nível **Info** lista os eventos INFO do arquivo agrupados por padrão (a análise guarda só erros e avisos; os INFO são lidos quando você escolhe). Sem busca, o primeiro nível é **Erros e avisos**, os guardados pela análise.
- **Desempenho:** a leitura roda em paralelo, fora da tela (ela continua respondendo), e o resultado de cada termo fica guardado enquanto a aba estiver aberta. Em arquivos acima de 1 GB a busca não roda a cada letra: digite e tecle **Enter** (ou **Procurar no arquivo inteiro**); dá para cancelar. Como referência, 250 MB levam de 1 a 4 segundos; 15 GB, cerca de 1,5 minuto para texto e 3 a 4 minutos para todos os INFO, conforme a máquina. Precisa do arquivo aberto na aba (análise restaurada: use **Abrir o arquivo**).

O **assistente do log** faz a mesma busca quando a pergunta cita um número de solicitação ou um trecho de mensagem (entre aspas ou como frase): a IA recebe o total exato, a contagem por nível, por hora e por formato de mensagem e uma amostra espalhada pelo período, e as linhas que ela cita abrem no Explorador.

### Ambiente

Versão do Fluig e codinome em destaque e blocos por assunto (plataforma, Java, sistema operacional, servidor), lidos do BootStrap do log. **Copiar ambiente** leva tudo para o ticket.

### Perguntar à IA

O botão flutuante **Perguntar à IA** abre o chat sobre o log. Só o resumo da análise e os eventos relacionados à pergunta vão ao servidor, com segredos ocultos; o log inteiro nunca é enviado e a conversa não é salva. As respostas citam as linhas como [L123] (clique para abrir o evento) e, quando há vários problemas, trazem um bloco colorido por problema com a confiança e o **Próximo passo**. Limite: 12 por minuto e 200 por dia por usuário.

### Aba Configurações

Envie os arquivos (processados **no navegador**, senhas mascaradas). Os blocos são **acordeões**: os achados (Conformidade e Entre os arquivos enviados) abrem sozinhos; Datasources, Logs e JVM ficam fechados; **Expandir todos** abre tudo. Valores no formato ‵\${env.VARIAVEL:padrão}‵ mostram o padrão, com aviso de que a variável pode trocá-lo.

- **Validação:** placar (Críticos, Atenção, Informativos), uma aba por arquivo (dê uma **Identificação** como "PROD core" e remova pelo ×), blocos de resumo (memória da JVM, Metaspace, upload máximo, HTTPS, tempo de transação, filas EJB, rotação do server.log, nível do log, wsdl-host, JAVA_HOME) e os achados por assunto com **valor atual × recomendado** e o artigo. Exemplos: HTTPS só com TLSv1.3 (acesso falha sem TLS 1.2), pools do FluigDS abaixo de 300, filas EJB abaixo de 50/60, memória acima de 12g ou Metaspace abaixo de 2g (10 dicas para turbinar o Fluig), server.log sem limite de tamanho, wsdl-host com IP fixo, HTTPS pelo proxy sem proxy-address-forwarding no http-listener (acesso via mobile/OAuth), MySQL sem allowPublicKeyRetrieval, JAVA_HOME de Linux num .bat.
- **Entre os arquivos enviados:** domain.xml sem host.xml (ou sem o conf), standalone.xml sem o conf, mistura de versões, HTTPS sem a chave DH de 2048 bits e memória do host.xml (‵\${env.FLUIG_SERVER_MEMORY_MAX:9g}‵) diferente da definida no conf.
- **Comparar dois arquivos:** escolha A e B (ex.: Produção e Homologação ou dois nós do cluster). **Por assunto** compara cada item pelo nome e separa as diferenças esperadas (IP, servidor, banco, usuário); cada assunto é um acordeão que já abre quando tem diferença. **Texto (linha a linha)** mostra os trechos diferentes, com o elemento de cada lado no cabeçalho (ex.: "DEV: datasource db_protheus × PROD: datasource AWS_ECOPOWER") e a opção de ocultar trechos que só mudam IP ou números.

### Aba Diagnóstico

Placar com o log (problemas conhecidos, gravidade alta, reinícios, operações lentas), a configuração (achados) e as **correlações** (ex.: falha de banco no log × datasource na configuração). Abaixo, o **Relatório técnico** no mesmo padrão do Resumo do monitoramento: selo de situação, cada seção num cartão (Ambiente, Log analisado, Reinícios, Problemas conhecidos, Principais erros, Operações lentas, achados de cada arquivo). **Copiar** leva o Markdown, sem log bruto nem credenciais.

### A análise fica guardada

O resultado é salvo **neste navegador** (IndexedDB), completo: ao navegar, recarregar ou fechar a aba, a análise continua lá, visível só para a conta que a fez. O log em si não é guardado: para ver o contexto depois, use **Reabrir** (Chrome/Edge) ou selecione o mesmo arquivo, que é só anexado. **Limpar análise** apaga tudo o que ficou neste navegador: a análise, a cópia do log baixado do ambiente e as consultas do DevTools (solicitação, dataset e raio-x, de todos os ambientes). Ao **Sair**, as consultas do DevTools também são apagadas.

### Paleta de comandos

**Ctrl+K** vai a qualquer tela e busca um erro do log já analisado (o Explorador abre filtrado).
`,
  },
  {
    id: "monitoramento",
    group: "Módulos",
    title: "Monitoramento do ambiente",
    summary: "Ver a saúde de um ambiente Fluig (memória, disco, logs, pools, banco e artefatos) com alertas.",
    body: md`
O **Monitoramento** reúne a situação de um ambiente Fluig em uma só tela, sem poluição: abas por assunto e alertas ordenados por severidade. Todas as consultas são **somente leitura**.

### Requisitos

- Um ambiente **ativo** com **acesso ao portal**: Basic (usuário e senha) ou qualquer outro tipo com o acesso ao portal cadastrado em Ambientes › Credenciais. O relatório e as licenças do Fluig só respondem com a **sessão do portal**; OAuth e token sozinhos não funcionam nesses endpoints.
- O usuário precisa ser **administrador** do Fluig. Sem permissão, o app informa o motivo.

### Abas

- **Visão geral:** situação (saudável, atenção ou crítica), KPIs com mini-gráfico e variação em relação à coleta anterior (usuários, heap, threads, latência do healthCheck) e os blocos recolhíveis **Precisa de atenção** (do mais grave ao menos grave) e **Serviços de apoio**. O cabeçalho de cada bloco mostra o resumo mesmo fechado; **Precisa de atenção** abre sozinho quando há alerta de severidade alta; **Serviços de apoio** começa sempre fechado. Cada alerta traz ícone e rótulo de severidade, não só cor.
- **Linha do tempo:** um gráfico por indicador (heap Old Gen com o pico da JVM, **memória da JVM** com heap + non-heap e a linha de 90% do -Xmx, memória do servidor, disco, Metaspace, usuários, threads, latência do healthCheck, diretório de logs e alertas), com período de 6 h, 12 h, 24 h, 7 ou 30 dias. Cada gráfico marca o **pico** e informa quando ocorreu, além de média e mínimo. Passe o mouse (ou use as setas) para ler o valor de cada coleta; as linhas tracejadas são os limites de 80% e 90%. Os botões **CSV** e **JSON** baixam as coletas do período (o CSV abre direto no Excel).
- **Leitura dos gráficos:** cada gráfico mostra o valor em números absolutos (GB, MB, ms), marca os **reinícios** do Fluig (pelo horário em que a JVM subiu) e informa a **idade da última leitura**; uma faixa fina mostra os períodos com e sem coleta.
- **Nó do cluster:** em ambiente com cluster, cada coleta guarda o nó que a atendeu (o sufixo do cookie JSESSIONID, por exemplo "abc123.node2" = node2). Na Linha do tempo, o seletor **Nó do cluster** filtra o histórico de um servidor só; a opção **Todos** sobrepõe os nós no mesmo gráfico, para comparar a memória de cada um. O nó da coleta atual aparece ao lado do horário da coleta e na aba Recursos. Instância única não tem sufixo, e o seletor não aparece.
- **Recursos:** medidores de heap (Old Gen e total), Metaspace, memória do servidor e disco, mais os dados do servidor (diretório de logs, temporário, heap e non-heap em uso, data em que o Fluig subiu, tempo ativo e nó do cluster).
- **Banco e pools:** produto, versão e driver do banco, e os pools de conexão. Quando todos vêm zerados, o app avisa que a estatística de pool provavelmente está desligada.
- **Licenças:** usuários ativos, total e restantes por tenant (GET /license/api/v1/licenses). Usuários acima do total geram alerta.
- **Artefatos:** aplicativos, core e sistema instalados, com busca por nome ou md5. Útil para achar widgets/layouts customizados e comparar ambientes.
- **Resumo:** texto em Markdown pronto para copiar e colar no atendimento.

### Serviços de apoio

O app consulta **GET /environment/api/v2/monitors** (API Environment oficial); se o ambiente não tiver essa API, tenta **GET /monitoring/api/v1/monitors/report/**, com o mesmo formato. Mostra o estado de Solr, servidor de licenças, e-mail, tempo real, OpenOffice, Analytics, Viewer e MS Office. Serviço **em falha** gera alerta; **não monitorado** significa que o Fluig não tem o serviço configurado.

### Linha do tempo e projeção de disco

Cada coleta (a agendada, no intervalo escolhido, e as abertas na tela, no máximo uma a cada 15 minutos por ambiente) guarda só números agregados: disco, diretório de logs, heap e o pico da JVM, heap e non-heap da JVM inteira, nó do cluster, Metaspace, memória, usuários, threads e o pico, latência do healthCheck e quantidade de alertas, por até 30 dias. A aba **Linha do tempo** mostra a evolução de cada indicador, e o painel **Projeção de disco** da Visão geral estima **em quantos dias o disco enche**, por regressão linear do espaço usado. A projeção aparece com pelo menos 3 coletas cobrindo 6 horas. É uma estimativa: rotação de logs e limpezas mudam a curva.

### Todos os ambientes

O Monitoramento usa o **ambiente selecionado no cabeçalho**. A situação de todos os ambientes com acesso ao portal fica no **Início**, no painel **Saúde dos ambientes**: um resumo com quantos estão críticos, em atenção, saudáveis e sem coleta, e uma lista com uma linha por ambiente (situação, alertas, serviços em falha, disco e quando foi coletado), do pior para o melhor, pela última coleta guardada nos últimos 7 dias. Aparecem 8 linhas; o restante abre em **Ver todos**. Clique numa linha para abrir o Monitoramento daquele ambiente.

### Avisos (notificações)

O **sino** no cabeçalho mostra os avisos do Monitoramento: disco a partir de 80% (crítico a 90%), previsão de disco cheio em até 15 dias, Solr ou servidor de licenças em falha, **pico de memória da JVM** (Old Gen acima de 90% entre uma coleta e outra, mesmo que a coleta tenha pego um valor menor) e qualquer alerta de severidade alta (por exemplo, healthCheck fora do ar). O mesmo aviso não se repete por 24 horas no mesmo ambiente. Quando configurado no servidor, o aviso também vai para um espaço do **Google Chat**.

### Coleta automática

O Supabase chama a coleta a cada minuto (pg_cron), e cada ambiente ativo com acesso ao portal é coletado no intervalo escolhido **no cadastro do ambiente** (Ambientes): a cada 3 min, 5 min, 15 min (padrão), 30 min ou 1 hora. Só owner e admin alteram. Intervalos menores pegam picos mais curtos, com mais chamadas ao Fluig. Assim a linha do tempo, a previsão de disco e os avisos funcionam mesmo sem ninguém com a tela aberta. **Atualizar a tela** é outra coisa: só recarrega enquanto a tela está aberta. O histórico guarda 30 dias e os avisos, 90 dias.

### Resumo semanal

Toda segunda-feira às 08:00 (Brasília), o Google Chat recebe um resumo dos últimos 7 dias de cada ambiente: pico do heap com dia e hora, pico de memória do servidor, disco e projeção, pico de usuários, pior latência do healthCheck, reinícios do Fluig percebidos, períodos sem coleta (ambiente fora do ar ou sem acesso) e quantos avisos foram enviados.

### Resumo para o cliente e JSON

Na aba **Resumo**, escolha **Técnico** ou **Para o cliente** (linguagem simples, sem termos técnicos, com recomendações). O botão **JSON** baixa a coleta completa para outras ferramentas.

### healthCheck

O app consulta **GET /healthCheck**, que não exige autenticação e responde 200 quando o Fluig está de pé. A pílula no topo mostra **Online** ou **Fora do ar** com o código HTTP e a latência. Latência acima de 2 s vira alerta.

### Alertas por regra

Heap (Old Gen) e Metaspace a partir de 80% (atenção) e 90% (crítico); pouco espaço em disco; diretório de logs muito grande; pouca memória livre no servidor; pool de conexões perto do limite; pools com estatística zerada; tamanho do banco indisponível; usuários acima das licenças; healthCheck fora do ar ou lento; reinício recente.

### Atualização e compartilhamento

Use **Atualizar** ou a atualização automática (30 s, 1 min ou 5 min). Se uma coleta falhar, o último resultado continua na tela junto do erro. O ambiente e a aba escolhidos ficam na **URL**, então você pode compartilhar o link da tela. O app reaproveita a sessão do portal por alguns minutos para não abrir um login novo a cada atualização.

### Limites

Os alertas são fatos observados no relatório, não diagnóstico de causa. Para investigar a causa de uma queda ou lentidão, use a tela **Análises**.
`,
  },
  {
    id: "inspetor",
    group: "Módulos",
    title: "DevTools (solicitações e datasets)",
    summary: "Aba DevTools de Análises: abrir uma solicitação pelo número e, em Datasets, o Raio-X dos customizados (o que cada um faz, dependências e riscos) e a consulta de qualquer dataset com filtros, direto no ambiente.",
    body: md`
O **DevTools** é uma aba da tela **Análises** e substitui as extensões de navegador de apoio ao Fluig: você consulta solicitações e datasets do ambiente sem abrir o portal. Tudo é **somente leitura**.

### Requisitos

- Um ambiente **ativo** com **acesso ao portal** (Basic, ou o acesso ao portal cadastrado num ambiente OAuth). As APIs de processos e datasets respondem com a **sessão do portal** do usuário; só com OAuth, o Fluig devolve 404/400 de permissão ou dataset vazio.
- O usuário do ambiente precisa ter permissão de ver as solicitações e os datasets consultados (o ideal é um administrador).

### Solicitação

Digite o **número da solicitação**. O app mostra:

- **Resumo:** processo, versão, situação, solicitante, atividade atual, responsável e prazo.
- **Dicas:** por exemplo, solicitação parada em atividade de **subprocesso** só avança quando o subprocesso terminar.
- **Campos do formulário:** agrupados (campos simples e tabelas pai-filho), com busca e o filtro **Só preenchidos** (ligado por padrão).
- **Tarefas**, **Histórico** (movimentações e observações) e **Anexos**.
- **No server.log:** com um log analisado na aba Logs, o botão **Procurar no log** cruza a solicitação com o arquivo: linhas que citam o número (ignorando medidas como "8642 ms") ou o código do processo, e erros e avisos a até 2 minutos de cada movimentação. Escolha o **horário do log** (o server.log não informa o fuso; a API do Fluig devolve as datas em UTC). Clique numa ocorrência para ver as linhas ao redor e use **Copiar evidências** para levar ao chamado. Se a página foi recarregada e o arquivo não está mais carregado, a busca usa só os erros guardados pela análise.

Erros do Fluig aparecem com o motivo (solicitação inexistente, sem permissão, sessão recusada).

### Datasets

Todos os datasets do ambiente numa visão só. A lista à esquerda separa por origem (**Customizados**, **Formulários**, **Padrão do Fluig** ou **Todos**), com busca por nome ou descrição. Ao abrir a visão, o app lê a lista e o código dos datasets customizados (somente leitura); **Atualizar** lê de novo. O dataset escolhido fica na URL (?ds=), então o link abre direto nele.

Cada dataset tem duas seções:

- **Raio-X** (só nos customizados, que têm código): para quando o cliente quer saber o que os datasets fazem e não tem documentação nem o arquivo .js.
  - **O que faz (pelo código):** o que o script consulta (tabelas e conexão de banco, serviços cadastrados, outros datasets, endereços), as colunas que devolve, os filtros (constraints) que entende, se grava dados e se é sincronizado.
  - **Depende dos datasets** e **Usado pelos datasets:** os que ele chama e os customizados que o chamam (clique para navegar). Formulários, processos e widgets que usam o dataset ainda não aparecem.
  - **Alertas** com a linha do código: senha ou token escritos no código, SQL montado concatenando valores (SQL injection), SQL recebido por filtro, conexão com o banco que não é fechada, sintaxe ES6 que o Rhino não aceita, resultado de outro dataset lido como JSON (values[i].coluna), dataset chamado dentro de laço, erro ignorado (catch vazio), IP fixo e integração sem HTTPS.
  - **Documentação oficial relacionada:** os artigos da TOTVS (TDN, Central de Atendimento, Fluig Agent Skills) ligados ao que o código usa (banco, serviço, sincronização, offline, filtros) e aos alertas; cada alerta tem o link **artigo oficial** (ex.: SQL concatenado → "Erro Possible SQL Injection ao consultar dataset customizado").
  - **Explicar com IA:** para que serve o dataset em linguagem de negócio, como funciona passo a passo, entradas, saída, integrações e riscos, citando as linhas do código (clique na citação para abrir o código naquela linha) e os artigos oficiais acima, que são as fontes da explicação. As senhas são ocultadas antes de o código ir para a IA, e ela não inventa regra de negócio que o código não mostra. Leva cerca de 30 segundos.
  - **Código** com números de linha (senhas aparecem como ••••), **Histórico de versões** (quem publicou e quando) e **Copiar documentação** (Markdown do dataset, com a explicação se já gerada).
- **Consultar** (qualquer dataset): escolha os **campos** (a lista vem da estrutura do dataset), adicione **filtros** (campo, valor inicial, valor final e tipo: MUST, SHOULD, MUST_NOT), **ordenação** e **limite**. O resultado mostra linhas, colunas e tempo de resposta; copie em **CSV** ou **JSON**, ou o **código** equivalente (DatasetFactory) para usar em eventos e formulários. A última consulta de cada dataset continua na tela enquanto a aba do navegador estiver aberta.

Nos customizados, os filtros da lista separam os datasets com alerta alto, com banco direto, com serviço ou integração, que gravam dados, sincronizados, inativos e sem código. **Copiar inventário** leva uma tabela com os datasets da lista para entregar ao cliente ou colar no chamado. Um dataset com código muito grande pode vir sem o código na leitura inicial: use **Carregar código** nele.

### Compartilhamento

A aba (?aba=devtools), o ambiente, a visão (?ver=solicitacao ou ?ver=datasets), o número da solicitação (?n=) e o dataset escolhido (?ds=) ficam na **URL**, então o link abre a mesma consulta. Links antigos das visões Dataset e Raio-X abrem a visão Datasets.
`,
  },
  {
    id: "historico",
    group: "Módulos",
    title: "Histórico",
    summary: "O que é registrado e onde encontrar.",
    body: md`
O app registra o que você executa para facilitar a auditoria e a repetição de testes.

| O quê | Onde ver | Como é guardado |
|---|---|---|
| **Execuções REST e SOAP** | Tela **Histórico** (todas, com filtros) e anexo do Diagnóstico | Método, URL (parâmetros sensíveis mascarados), headers (valores sensíveis mascarados), status, tempo e até 100 KB da resposta. |
| **Conversas do assistente** | Lista lateral do Assistente IA | Perguntas, respostas e fontes citadas. |
| **Diagnósticos** | Lista lateral do Diagnóstico | Texto (já com segredos ocultados), resultado e fontes. |

No SOAP, o histórico guarda o envelope **com os marcadores** ‵{{ENV_USERNAME}}‵/‵{{ENV_PASSWORD}}‵ e oculta elementos sensíveis (senha, token...).

### Tela Histórico

Abre pelo botão discreto **Histórico** ao lado da busca do Catálogo (ou pelo Ctrl+K). No topo ficam os números das chamadas com os filtros atuais: total, taxa de sucesso, com erro e a divisão REST · SOAP.

1. **Buscar:** digite parte da URL, do método, da operação SOAP ou da mensagem de erro. A lista atualiza enquanto você digita e não diferencia maiúsculas de minúsculas.
2. **Filtrar:** as abas **Todas**, **Sucesso** (2xx) e **Com erro** (fora de 2xx ou sem resposta) mostram quantas há em cada uma; ao lado da busca, tipo (REST ou SOAP), período (24 horas, 7 ou 30 dias), ambiente e **Só as minhas**.
3. **Clique em um registro** para abrir o detalhe num painel lateral (Esc fecha): headers e corpo da requisição e da resposta (com valores sensíveis mascarados).
4. No detalhe:
   - **Abrir no catálogo** (REST): abre a **Chamada livre** do catálogo com ambiente, método, caminho, parâmetros, headers e corpo. Valores que foram mascarados (‵***‵) voltam vazios e desligados, para você preencher de novo.
   - **Diagnosticar** abre o Diagnóstico com o registro anexado.
   - **Excluir** remove o registro.
5. **Excluir meus registros filtrados** remove de uma vez **todos os seus** registros que correspondem aos filtros, inclusive os de outras páginas. Sem filtros, o botão vira **Excluir todo o meu histórico**. Sempre há uma confirmação antes.

> Você vê os registros de todos os membros do workspace (marcados como **outro membro**), mas só pode excluir os seus. A exclusão não pode ser desfeita.
`,
  },
  {
    id: "avaliacoes",
    group: "Módulos",
    title: "Avaliações e qualidade das respostas",
    summary: "👍/👎 nas respostas da IA e nos artigos indicados, lacunas automáticas, fila de revisão da equipe e avaliação automática.",
    body: md`
As avaliações mostram onde a IA e as indicações de artigo acertam ou erram, para a equipe corrigir a base e as regras e medir a evolução.

### Avaliar uma resposta

Embaixo de cada resposta há **👍** e **👎**:

- **Assistente IA**, **Perguntar à IA do log** e o assistente do **Catálogo**.
- **Artigo indicado para um problema do log:** em Problemas conhecidos, a pergunta **"Este artigo resolveu?"** avalia a ligação problema → artigo.

No 👎 você pode dizer o motivo (Informação incorreta, Incompleta, Fonte errada ou fora do assunto, Desatualizada para a versão, Não respondeu a pergunta, Outro) e escrever um comentário. Clicar de novo desfaz. Antes de gravar, a pergunta e a resposta passam por anonimização: senhas, tokens, cookies, e-mails, CPF, CNPJ, IPs e o domínio de URLs que não são da documentação oficial viram marcadores (a equipe que revisa não vê dado de cliente).

### Lacunas automáticas

Quando o assistente responde que a documentação importada não traz a informação, a resposta entra sozinha na fila como **Detectada automaticamente**, sem esperar o 👎. É assim que aparecem os assuntos que faltam na base.

### Fila de revisão (equipe da plataforma)

Em **/interno/avaliacoes** (atalho no menu para quem é da equipe):

- Abas **Para revisar**, **Revisadas**, **Casos de teste**, **Descartadas** e **Todas**; busca por texto e filtros por tela, nota (👍/👎), motivo e origem (usuário ou automática).
- Métricas: total, % de 👎 por superfície e os motivos mais comuns.
- Cada item mostra a pergunta, a resposta, as fontes citadas e a **versão da configuração** (modelo e regras) que respondeu, para comparar antes e depois de um ajuste.
- Revisar, com anotação:

| Status | Quando usar |
|---|---|
| **Revisado** | Lida e resolvida (ou a resposta já estava certa). Caso pontual, que não precisa ser testado de novo. É o destino da maioria. |
| **Virou caso de teste** | Pergunta de **referência**, certa ou errada: um problema frequente ou crítico, ou um tipo de pergunta que ainda não tem representante. Na anotação, a resposta esperada e as URLs que ela deve citar. Resposta certa também entra: ela protege o que funciona contra mudanças que pioram. |
| **Descartado** | Não procede: clique errado, fora do assunto do Fluig ou sem como avaliar. |

- O conjunto de casos de teste deve ser pequeno e variado (de 30 a 100 perguntas, cobrindo os temas principais). Sem URL na anotação, o teste não confere a fonte, só a resposta.
- **Exportar casos de teste** baixa um CSV.

### Avaliação automática

Quem administra roda ‵npm run avaliar‵: o script refaz cada pergunta marcada como **Virou caso de teste** no app publicado, confere se a resposta citou a URL esperada e, se configurado, pede a um juiz (LYNN) que compare com a resposta esperada (certo, parcial, errado). O resultado vai para ‵scripts/eval/resultados/‵ e aponta **regressões** em relação à rodada anterior.

### Base de conhecimento

Em **/interno/base-conhecimento** a equipe consulta os documentos e os trechos importados (TDN, Central de Atendimento, API, SDK, Ajuda), útil para conferir se um artigo citado está na base.
`,
  },
  {
    id: "configuracoes",
    group: "Módulos",
    title: "Ambientes",
    summary: "Gerenciar ambientes e credenciais.",
    body: md`
Em **Ambientes** você cria e edita os ambientes (veja [Ambientes e credenciais](#ambientes-credenciais)).

- **Novo ambiente:** nome, URL base, autenticação, "ativo" e "permitir métodos que alteram dados".
- **Ativar e desativar:** a chave na coluna **Situação** da lista liga ou desliga o ambiente na hora, sem abrir a edição. Ambiente inativo não executa chamadas e fica fora da coleta agendada; o cadastro e as credenciais continuam guardados. A troca fica na auditoria.
- **Editar ambiente:** altera esses campos. Mudar o tipo de autenticação apaga as credenciais.
- **Credenciais:** cadastre, substitua ou remova. Os valores nunca são exibidos.
- **Excluir ambiente:** remove o ambiente; requisições salvas que o usavam continuam existindo, sem ambiente associado.

Somente **proprietários e administradores** do workspace gerenciam ambientes e credenciais.
`,
  },

  /* ------------------------- Segurança e limites ------------------------- */
  {
    id: "seguranca",
    group: "Segurança e limites",
    title: "Segurança e privacidade",
    summary: "Como o app protege credenciais, ambientes e dados.",
    body: md`
### Acesso e papéis

O login usa **Supabase Auth**. Os dados são isolados por **workspace** com **Row Level Security (RLS)**: ninguém enxerga ambientes, coleções, histórico ou conversas de outro workspace.

| Papel | O que pode |
|---|---|
| **Proprietário / Administrador** | Tudo, incluindo gerenciar ambientes e credenciais. |
| **Membro** | Testar e gerar código no catálogo (inclusive a Chamada livre e a importação de WSDL), usar Assistente e Diagnóstico. |
| **Leitor** | Apenas consultar dados; não executa chamadas nem usa a IA. |

### Workspaces: times, clientes e analistas TOTVS

Cada **time TOTVS** (Suporte padrão, Prime, Cloud, Consultoria...) e cada **cliente** (empresa) é um workspace, e os ambientes dele (por exemplo HML e PRD) ficam lá. Cada pessoa só enxerga os workspaces de que participa. Em **Workspaces** (menu do avatar), owner e admin usam **Convidar pessoas**: escolhem o papel e a forma de convidar (as duas ficam no mesmo painel):

- **Por e-mail:** quem ainda não tem conta recebe um convite, define a senha no primeiro acesso e entra direto no workspace. Enquanto a pessoa não entra, a lista mostra **convite pendente** e o botão **Reenviar convite** (até 3 vezes por hora para a mesma pessoa).
- **Por link:** no mesmo painel **Convidar pessoas**, escolha **Por link** e gere um link com o papel, a validade (1, 7 ou 30 dias), um limite de usos opcional e, se quiser, um domínio de e-mail aceito (por exemplo ‵totvs.com.br‵, que vale também para subdomínios como ‵ext.totvs.com.br‵). O link aparece **uma vez só**, na criação; copie e envie. Quem abre o link entra na conta (ou cria uma) e clica em **Entrar no workspace**. Um link pode ser cancelado a qualquer momento.

Quem participa de mais de um workspace escolhe o **workspace ativo** no menu do avatar; escolher um ambiente no cabeçalho também ativa o workspace dele. Coleções, conversas e avisos seguem o workspace ativo.

No cadastro sem convite, só e-mails de fora da TOTVS ganham um **workspace pessoal**. Quem é da TOTVS (‵totvs.com.br‵ e subdomínios, ‵totvs.com‵, ‵fluig.com‵) entra sem workspace e pede ao admin do time o link de convite.

A **equipe da plataforma** usa a mesma tela **Workspaces**, com uma visão própria: vê todos os workspaces e, na aba **Pessoas**, todas as contas (com filtros "Fora de time TOTVS" e "Sem workspace"). Em cada workspace, o botão **Editar workspace** renomeia, muda o tipo e arquiva; o ícone de setas ao lado de cada membro transfere a pessoa (para várias de uma vez, marque as caixas ao lado dos nomes, ou a do título para todos, e use **Transferir selecionadas**; cada pessoa é transferida separadamente e a mensagem diz quem não pôde ir e por quê); a seção **Ambientes** move um ambiente para outro workspace. Em resumo, a equipe renomeia workspaces, transfere pessoas (**mover**: sai da origem e leva as conversas do assistente, o histórico, os diagnósticos, as avaliações, as coleções, os WSDLs e, se marcado, os ambientes que criou; **adicionar**: fica nos dois e os dados não mudam de lugar), move ambientes de um workspace para outro (as coletas do Monitoramento, os avisos e os tokens do widget vão junto; histórico e requisições salvas ficam onde estavam, sem o vínculo com o ambiente), define o tipo (time, cliente ou pessoal) e arquiva workspaces que ficaram vazios. Tudo fica na auditoria.

Workspace sem membros e sem ambientes também pode ser **excluído** pelo staff (**Excluir workspace**, confirmando com o nome). A exclusão só acontece se não sobrou nenhum dado nele (conversas, histórico, diagnósticos, coleções, WSDLs, avaliações, coletas, avisos ou tokens); se sobrou, a tela mostra o quê e nada é excluído. Os links de convite e a auditoria do workspace excluído vão junto; a exclusão fica registrada na auditoria do workspace ativo de quem excluiu.

**Analistas TOTVS** têm um papel de plataforma, gravado só pelo servidor: veem **todos os clientes**, mas em **modo leitura** (Monitoramento, DevTools, consultas no Tester e no SOAP). Para alterar ambientes ou credenciais de um cliente, o analista usa **Entrar como admin** no cliente; o acesso aos ambientes do cliente e a entrada ficam registrados na **auditoria do cliente**. Administradores TOTVS também criam clientes e gerenciam membros de qualquer cliente. Com vários clientes visíveis, o seletor de ambiente e as listas mostram e buscam pelo nome do cliente.

### Limites de uso

Para proteger o Fluig dos clientes, cada usuário tem limites por minuto, contados no banco (valem para todas as instâncias do servidor): chamadas REST e SOAP feitas pelo catálogo (60), coletas do Monitoramento abertas na tela (20), consultas do DevTools (90), gravações de ambientes e credenciais (20) e perguntas ao assistente do log (12 por minuto, 200 por dia). Passando do limite, a tela pede para aguardar alguns segundos.

### Atividade (auditoria)

O app registra quem criou, alterou ou excluiu ambientes, quem salvou ou removeu credenciais e acesso ao portal, quem mudou o intervalo da coleta e quem consultou solicitações e datasets pelo DevTools (acesso a dados do cliente). Os registros não guardam senhas nem dados das consultas, ficam 365 dias e não podem ser alterados nem apagados pelo app. Owners e admins veem a **Atividade recente** em Ambientes.

### Credenciais

- Ficam **cifradas no servidor** (AES-256-GCM) e **nunca são enviadas ao navegador**. O banco também impede o navegador de ler ou gravar essa coluna.
- A chave do LYNN e a do Supabase de serviço existem **só no servidor**.

### Proteção das chamadas

- Você informa apenas o **caminho**; a URL final é sempre montada a partir da URL base do ambiente. Não existe chamada para URL arbitrária.
- Faixas de IP **internas, de loopback, de metadados de nuvem e reservadas** são bloqueadas, inclusive quando um nome de domínio resolve para elas.
- **Redirecionamentos não são seguidos.**
- **Escrita só com liberação no ambiente.** Operações que alteram dados exigem a opção "Permitir métodos que alteram dados" marcada no ambiente.
- Limites de tempo (30 s REST, 45 s SOAP) e de tamanho de resposta.

### O que vai para a IA

- **Assistente:** a sua pergunta, o histórico recente da conversa e os trechos da documentação encontrados.
- **Diagnóstico:** o texto que você colou **depois** da ocultação de segredos, os sinais detectados, os dados não sensíveis do ambiente (nome, host, tipo de autenticação) e a requisição anexada (também com segredos ocultados).
- Nenhuma credencial cadastrada é enviada à IA.
- A IA é um agente próprio da tenant no **LYNN** (TOTVS), chamado pelo servidor com uma chave que só tem o escopo ‵agent:run‵. A chave nunca chega ao navegador.

### Proteções do navegador

- As rotas internas do app recusam chamadas vindas de **outros sites** (proteção contra CSRF), além de exigirem sessão válida e JSON.
- O app envia headers de segurança: **Content-Security-Policy** (o navegador só se conecta ao próprio app e ao Supabase), proibição de abrir o app dentro de outro site (**frame-ancestors**/**X-Frame-Options**), **nosniff**, **Referrer-Policy** e **HSTS**.
- As chamadas ao Fluig e à IA saem **do servidor**, nunca do navegador.

### Auditoria

Execuções e diagnósticos ficam registrados no histórico, com valores sensíveis mascarados. Cada usuário pode excluir apenas os próprios registros.
`,
  },
  {
    id: "limites",
    group: "Segurança e limites",
    title: "Limites e tamanhos",
    summary: "Quotas e tetos que você pode encontrar.",
    body: md`
| Recurso | Limite |
|---|---|
| Chamada REST | 30 s de tempo limite; leitura de até 2 MB da resposta; 1 MB exibido na tela |
| Chamada SOAP | 45 s de tempo limite |
| Corpo de requisição | até 1 MB |
| Histórico guardado | até 100 KB de resposta e 20 KB de corpo de requisição por execução |
| Tela Histórico | 25 registros por página |
| Importação de WSDL | arquivo de até 2 MB; até 40 serviços por importação; até 12 documentos (WSDL e imports) por serviço |
| Assistente IA | 4.000 caracteres por pergunta; 8 perguntas/minuto; 300/dia por usuário |
| Diagnóstico | 20.000 caracteres; 5 diagnósticos/minuto; 100/dia por usuário |
| Catálogo | 20 resultados por página |
`,
  },

  /* ------------------------------- Referência ------------------------------ */
  {
    id: "problemas-comuns",
    group: "Referência",
    title: "Problemas comuns",
    summary: "Mensagens frequentes e o que fazer.",
    body: md`
### "tenantNotSelected" ou 404 na API REST

O Fluig não identificou o tenant da chamada. Em um ambiente de teste isso ocorreu usando **Basic** na API REST. Use um ambiente com **OAuth 1.0a** (veja [Ambientes e credenciais](#ambientes-credenciais)).

### "Empresa não encontrada" ou "exige a empresa (tenant)" no Monitoramento ou DevTools

O servidor tem várias empresas e o login do portal precisa saber qual usar (comum no Fluig 1.8). Em **Ambientes › Credenciais**, informe a **empresa (tenant)**: o número do endereço do portal, como o 2 em /portal/p/2/home, junto com o usuário e a senha.

### 401 ou 403 na API REST

- Confira consumer key, consumer secret, access token e token secret do aplicativo OAuth.
- Um **403** com credenciais corretas costuma indicar que o **usuário aplicativo não tem permissão** naquela rota (algumas rotas, como as de monitoramento, são de administração).
- Use **Diagnosticar este erro** para uma análise guiada.

### "Falha de login" (SOAP)

Os métodos SOAP recebem usuário e senha como parâmetros. Verifique se o ambiente é **Basic** ou tem o **acesso ao portal** cadastrado, se o usuário e a senha estão corretos e se o envelope usa os marcadores ‵{{ENV_USERNAME}}‵ e ‵{{ENV_PASSWORD}}‵ (ou valores válidos).

### "O ambiente está em modo somente leitura"

A operação não é uma consulta. Se for realmente necessário, um proprietário ou administrador pode ligar **Permitir métodos que alteram dados** em **Ambientes**. Prefira fazer isso em ambiente de homologação.

### "O caminho informado sai da URL base do ambiente"

Informe só o caminho (começando com ‵/‵), sem o endereço do servidor.

### "Tempo limite excedido"

A rota demorou mais que o limite. Reduza o volume com filtros ou paginação. Se acontece com qualquer rota, verifique a disponibilidade do ambiente.

### "Falha na verificação do certificado TLS"

O servidor do ambiente usa um certificado que não pôde ser validado (autoassinado, expirado ou cadeia incompleta). Corrija o certificado do ambiente; o app não ignora esse erro.

### Não consigo importar um WSDL

- Confirme que o ambiente está **ativo** e que o caminho é do tipo ‵/webdesk/<Serviço>?wsdl‵.
- Se o arquivo enviado referencia imports externos, importe pelo ambiente.
- Veja os **Avisos** exibidos após a importação.

### "Sessão expirada"

Recarregue a página e entre novamente.

### O assistente respondeu "não encontrei informação suficiente"

Reformule com nomes exatos de serviços ou métodos, consulte o **Catálogo** e verifique o WSDL ou o Swagger do seu ambiente.

### Desenvolvimento local em rede corporativa

Se o servidor local não consegue validar a sessão ou acessar o Fluig por causa de inspeção TLS da rede, inicie o Node com ‵--use-system-ca‵ (Node 22.15 ou superior).
`,
  },
  {
    id: "glossario",
    group: "Referência",
    title: "Glossário",
    summary: "Termos usados no app.",
    body: md`
| Termo | Significado |
|---|---|
| **Ambiente** | Uma instalação do Fluig cadastrada no app (URL base + autenticação). |
| **Tenant** | Empresa/inquilino dentro de um Fluig multi-tenant. |
| **API pública** | API REST do Fluig acessível por OAuth 1.0a, sob o prefixo ‵/api/public‵ (REST antigo) ou por módulo (REST novo). |
| **OAuth 1.0a** | Protocolo de autenticação com chaves do aplicativo (consumer key/secret) e do usuário (access token/secret), com assinatura HMAC-SHA1 a cada chamada. |
| **Consumer key / secret** | Identificador e segredo do **aplicativo** cadastrado no Fluig. |
| **Access token / token secret** | Identificador e segredo do **usuário aplicativo** (ou do usuário que autorizou). |
| **WSDL** | Arquivo que descreve um Web Service SOAP: operações, parâmetros, endereço e SOAPAction. |
| **Envelope SOAP** | O XML enviado a um Web Service (Envelope, Header e Body). |
| **SOAPAction** | Cabeçalho que identifica a operação SOAP chamada. |
| **SOAP Fault** | Resposta de erro de um Web Service SOAP. |
| **SDK** | Componente Java do Fluig acessado por ‵FluigAPI‵ (em eventos customizados, ‵fluigAPI‵). |
| **Swagger / OpenAPI** | Descrição estruturada das APIs REST novas. |
| **Marcador** | Texto como ‵SUA_SENHA‵ ou ‵NAMESPACE_DO_WSDL‵ que você deve substituir. |
| **RLS** | Row Level Security: regra do banco que isola dados por workspace. |
| **Workspace** | Espaço de trabalho que agrupa ambientes, coleções, histórico e conversas. |
`,
  },
  {
    id: "fontes",
    group: "Referência",
    title: "Fontes da documentação",
    summary: "De onde vêm os dados do catálogo e do assistente.",
    body: md`
O conteúdo vem exclusivamente de fontes oficiais:

- **api.fluig.com/latest:** Swagger de cada API REST nova publicada.
- **api.fluig.com/old:** páginas de recursos do REST antigo.
- **api.fluig.com/old/sdk:** Javadoc do SDK (serviços e a classe ‵FluigAPI‵).
- **TDN (TOTVS):** documentação dos Web Services SOAP e páginas da plataforma (desenvolvimento, eventos, datasets, integração, configuração, instalação, segurança, logs e mais).
- **Central de Atendimento TOTVS:** artigos públicos de suporte do Fluig (soluções de problemas comuns, mensagens de erro, procedimentos). É a fonte priorizada ao sugerir a solução de um problema detectado na análise de logs.
- **Este guia:** descreve o uso do próprio aplicativo.

O TDN bloqueia acesso automatizado; por isso as páginas dele são **salvas manualmente** e importadas de arquivo. A Central de Atendimento é importada automaticamente pela API pública do seu Help Center.

Cada entrada guarda o **link da fonte**. Se algo parecer divergente da sua versão do Fluig, confirme no **WSDL** ou no **Swagger do seu ambiente**, que refletem a versão exata instalada.
`,
  },

  /* ----------------------------- Administração ---------------------------- */
  {
    id: "administracao",
    group: "Administração",
    title: "Para administradores",
    summary: "Configuração, migrations e atualização da documentação.",
    body: md`
Esta seção é para quem mantém a instalação do app.

### Variáveis de ambiente

| Variável | Uso |
|---|---|
| ‵NEXT_PUBLIC_SUPABASE_URL‵ / ‵NEXT_PUBLIC_SUPABASE_ANON_KEY‵ | Conexão pública com o Supabase. |
| ‵SUPABASE_SERVICE_ROLE_KEY‵ | Somente servidor: gravação de credenciais cifradas, Storage e importação. **Nunca** use o prefixo ‵NEXT_PUBLIC‵. |
| ‵CREDENTIALS_ENCRYPTION_KEY‵ | 32 bytes (64 caracteres hex ou base64) para cifrar credenciais. Se for perdida, as credenciais precisam ser cadastradas de novo. |
| ‵LYNN_API_KEY‵ | Somente servidor: chave do LYNN (TOTVS) usada pelo assistente, diagnóstico, chat do log e tradução do catálogo. Crie no LYNN Builder só com o escopo ‵agent:run‵. |
| ‵LYNN_PROJECT‵ / ‵LYNN_AGENT_ID‵ | Projeto e agente executados (o agente precisa ser **próprio da tenant**: agentes instalados não respondem por chave de API). |
| ‵LYNN_BASE_URL‵ | Opcional. Endereço da organização (padrão ‵https://totvs.studio.lynn.totvs.ai‵). |

### Configurar a IA (LYNN)

1. No LYNN Builder da sua organização, crie um **agente próprio** (por exemplo, Start → LLM Chat → End). O app manda tudo num texto só: as instruções do Fluig Hubble, o histórico e a pergunta com os trechos da documentação. O agente deve passar esse texto ao LLM Chat e devolver a resposta dele no End, sem acrescentar regras que conflitem.
2. Crie uma **chave de API** só com o escopo ‵agent:run‵ e, em "Agentes selecionados", escolha esse agente. Nenhum outro escopo é necessário.
3. Preencha ‵LYNN_API_KEY‵, ‵LYNN_PROJECT‵, ‵LYNN_AGENT_ID‵ e, se a organização não for a padrão, ‵LYNN_BASE_URL‵, no ‵.env‵ e na Vercel.
4. **Busca semântica (opcional):** rode ‵npm run ingest -- --source=lynn-kb‵ na máquina do administrador. O script copia a base de conhecimento do Fluig Hubble para uma base própria no LYNN ("Hubble – documentação Fluig"), treina, publica e mostra o ‵LYNN_KB_ID‵. Coloque esse id no ‵.env‵ e na Vercel. Rode de novo depois de cada importação: só o que mudou é reenviado. A chave do app precisa do escopo ‵kb:run‵.
5. Faça uma pergunta no Assistente. Se algo estiver errado, a mensagem indica o motivo: chave recusada (401), sem permissão para o agente (403), projeto ou agente inexistente (404) ou limite de requisições (429).

Na Vercel, cadastre as mesmas variáveis. No Supabase, em **Authentication > URL Configuration**, defina o **Site URL** do app e inclua ‵/auth/callback**‵ nas **Redirect URLs** (com os asteriscos: o cadastro por link de convite volta com ‵?next=/convite/...‵).

### Migrations (SQL Editor do Supabase, nesta ordem)

1. ‵20261104000001_core_workspaces.sql‵ (perfis, workspaces, papéis e RLS)
2. ‵20261104000002_catalog.sql‵ (catálogo e fontes)
3. ‵20261104000003_knowledge_base.sql‵ (base de conhecimento)
4. ‵20261104000004_workspace_data.sql‵ (ambientes, coleções, histórico, SOAP, IA, diagnósticos)
5. ‵20261104000005_parameter_argument_location.sql‵ (argumentos de métodos SOAP/SDK)
6. ‵20261104000006_kb_fulltext_search.sql‵ (busca do assistente)
7. ‵20261104000007_catalog_topics.sql‵ (assuntos do catálogo); depois rode ‵npm run ingest -- --source=topics‵ para classificar as entradas já importadas
8. As demais, na ordem do nome do arquivo, até ‵20261221000026_transfer_member_data.sql‵ (0025: times, links de convite e transferência pelo staff; 0026: mover a pessoa com os dados dela)

Todas são idempotentes.

### Importar ou atualizar a documentação

Os comandos usam a service role e rodam na máquina do administrador:

‵‵‵bash
npm run ingest -- --source=rest-new   # api.fluig.com/latest
npm run ingest -- --source=rest-old   # api.fluig.com/old
npm run ingest -- --source=sdk        # Javadoc do SDK
npm run ingest -- --source=tdn        # páginas do TDN salvas em documentos/
npm run ingest -- --source=central    # artigos públicos da Central de Atendimento (API Zendesk)
npm run ingest -- --source=help       # este guia
npm run ingest -- --source=all --dry-run   # simula, sem gravar
‵‵‵

Para o TDN, salve a página (Salvar como HTML) na pasta ‵documentos/‵ e rode ‵--source=tdn‵. As importações são **idempotentes**: rodar de novo não duplica dados.

Em rede corporativa com inspeção TLS, o comando já usa o repositório de certificados do sistema (‵--use-system-ca‵).

### Testes automatizados

‵‵‵bash
npm test
‵‵‵

Roda os testes com o executor nativo do Node (sem dependências extras): criptografia das credenciais, bloqueio de SSRF, assinatura OAuth 1.0a (vetor da RFC 5849), ocultação de segredos, proteção contra CSRF, leitura de WSDL e de SOAP Fault, geradores de código, ponte Código → Testar/Chamada livre, filtros do catálogo e do histórico. Os testes não acessam o banco nem o Fluig.
`,
  },
];

export const HELP_GROUPS: HelpGroup[] = ["Começando", "Módulos", "Segurança e limites", "Referência", "Administração"];

export function sectionsByGroup() {
  return HELP_GROUPS.map((group) => ({
    group,
    sections: HELP_SECTIONS.filter((s) => s.group === group),
  }));
}
