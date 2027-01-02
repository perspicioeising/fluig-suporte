/**
 * Catálogo de problemas conhecidos do Fluig, reconhecidos por padrões no server.log.
 * Determinístico: só aponta FATOS observados e aponta o procedimento oficial; não conclui
 * causa sem evidência. As URLs são da Central de Atendimento TOTVS (fontes oficiais).
 */

import { isSlowOperation, mayBeSlow, parseParams, parseSlow, parseSyncEnd, slowKind, slowThreshold, type SlowKind } from "./slow-ops";
import { detach } from "./detach";
import type { LogEvent } from "./log-parser";

export type Severity = "alta" | "media" | "baixa";

export type KnownIssue = {
  id: string;
  title: string;
  severity: Severity;
  /** O que procurar na mensagem/detalhe do evento. */
  pattern: RegExp;
  /** Não conta o evento quando isto também casa (ex.: Solr respondeu, então não está fora do ar). */
  exclude?: RegExp;
  /** Só considera eventos destes níveis (vazio = qualquer). */
  levels?: ("ERROR" | "FATAL" | "WARN")[];
  /** Explicação curta e neutra (fato, não diagnóstico fechado). */
  hint: string;
  /** Procedimento oficial (Central de Atendimento TOTVS). */
  reference?: string;
  /** Título do procedimento, quando a URL não traz o nome da página (ex.: TDN com pageId). */
  referenceTitle?: string;
  /**
   * Termos de busca (pt-BR) usados para localizar a página oficial correspondente na base
   * de conhecimento (search_kb_chunks). Curados para casar com os títulos do TDN já ingeridos.
   * Sem isto, o problema não busca solução automática na base.
   */
  kbQuery?: string;
  /**
   * Passos objetivos de investigação (o que testar/verificar para confirmar a causa).
   * Acionáveis e, de preferência, somente leitura. Complementam o `hint` (o que é) e a
   * solução documentada (onde ler) com o "como investigar agora".
   */
  checks?: string[];
};

/**
 * Linhas do monitor JSChronos ("executou por", "params: [...]"): já viram Operações lentas, então
 * não contam como "erro sem regra conhecida".
 */
export function isSlowMonitorLine(category: string): boolean {
  return /jschronos/i.test(category);
}

/**
 * Texto de um padrão do log para casar com as regras: a mensagem e as linhas "Caused by:" guardadas
 * (ErrorGroup.causes). Mesma base da detecção, que olha mensagem + detalhe: sem as causas, um padrão
 * reconhecido pelo "Caused by" aparecia também em "Erros sem regra conhecida".
 */
export function groupText(g: { sample: string; causes?: string[] }): string {
  return g.causes?.length ? `${g.sample}\n${g.causes.map((c) => `Caused by: ${c}`).join("\n")}` : g.sample;
}

/** O texto (mensagem e, se houver, detalhe) caracteriza o problema? Considera o `exclude`. */
export function issueMatches(issue: Pick<KnownIssue, "pattern" | "exclude">, text: string): boolean {
  return issue.pattern.test(text) && !(issue.exclude && issue.exclude.test(text));
}

/**
 * Mensagens do compilador Rhino típicas de sintaxe fora do ES5 (const/let, =>, crases, class).
 * Restrito ao Rhino (EvaluatorException/SyntaxError) para não casar erro de sintaxe de SQL.
 */
const RHINO_ES6_MESSAGE = /(?:EvaluatorException|SyntaxError): (?:missing ; before statement|syntax error|invalid property id|missing \) after)/i;

export const KNOWN_ISSUES: KnownIssue[] = [
  {
    id: "indexer-solr-down",
    title: "Serviço de indexação (Solr/Indexer) indisponível",
    severity: "alta",
    // Solr responde na porta 8983. Falha ao validar o core ou conexão recusada ao Solr indica
    // que o serviço de indexação (fluig_Indexer) está parado ou inacessível — causa comum de
    // erros em cascata de indexação de documentos (FDNIndexerService).
    pattern: /Failed to validate Solr core|SolrServerException|refused connection at.*\/solr|:8983\/solr|FDNIndexerService|IndexerException/i,
    // "Error from server at ..." é resposta do Solr: ele está no ar e recusou a operação (outro problema).
    exclude: /RemoteSolrException|Error from server at|Server error writing document/i,
    hint: "O serviço de indexação (fluig_Indexer / Solr) está parado ou inacessível (normalmente na porta 8983). Enquanto estiver fora, a indexação de documentos falha em cascata. Verifique se o serviço fluig_Indexer está em execução e se a porta 8983 responde no servidor.",
    kbQuery: "servidor de indexação",
    checks: [
      "Confirme se o serviço fluig_Indexer (Solr) está em execução no servidor.",
      "Do próprio servidor do Fluig, teste se a porta 8983 responde (ex.: http://localhost:8983/solr).",
      "Verifique se o Solr não caiu por falta de memória ou foi derrubado junto com um reinício do Fluig.",
      "Após subir o Indexer, confirme no log se as mensagens de falha de indexação cessaram.",
    ],
  },
  {
    id: "indexer-solr-remote-error",
    title: "Solr recusou a indexação de documentos (Error from server)",
    severity: "media",
    // O Solr está no ar e respondeu com erro à gravação/extração do documento. A causa vem no fim
    // da mensagem, depois da URL (ex.: "Error loading class 'solr.extraction.ExtractingRequestHandler'").
    pattern: /RemoteSolrException|Error from server at \S*\/solr|Server error writing document id/i,
    hint: "O servidor de indexação (Solr) está no ar, mas respondeu com erro ao indexar documentos. A documentação oficial cita como causas problemas na versão do Fluig, outro serviço ocupando a porta 8983 ou memória insuficiente para o Solr (padrão de 512 MB). Quando a causa é \"Error loading class 'solr.extraction.ExtractingRequestHandler'\", o Solr não carregou o módulo de extração de conteúdo: o Fluig passa a indexar só os metadados (\"Indexing only metadata for document\") e a busca pelo conteúdo dos documentos deixa de encontrá-los.",
    reference: "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891192511379-Fluig-Plataforma-ECM-Ao-indexar-documentos-retorna-o-erro-Server-error-writing-document-id-FORM-to-the-index",
    kbQuery: "ao indexar documentos server error writing document id",
    checks: [
      "Leia a causa no fim da mensagem, depois da URL do Solr (no Explorador, abra o evento e veja a mensagem completa).",
      "Se a causa for \"Error loading class 'solr.extraction.ExtractingRequestHandler'\": confira se a versão do fluig_Indexer corresponde à do Fluig (atualização incompleta do Indexer) e procure no log as linhas \"Indexing only metadata for document\" para medir o impacto.",
      "Confirme que nenhum outro serviço usa a porta 8983 no servidor do Indexer.",
      "Veja a memória do Solr em [Instalação fluig Indexer]/solr/bin/solr.in.cmd (ou solr.in.sh): a documentação indica SOLR_JAVA_MEM=-Xms2048m -Xmx3072m.",
      "Atualize a plataforma para a versão mais recente, conforme o Guia de atualização, se o ambiente estiver desatualizado.",
    ],
  },
  {
    id: "db-connection-lost",
    title: "Falha/perda de conexão com o banco de dados",
    severity: "alta",
    // Só padrões inequívocos de conexão com BANCO. "Connection refused/reset" solto é ambíguo
    // (casa Solr, serviços externos etc.), então exigimos contexto JDBC/datasource/Hibernate.
    // IJ000453/IJ031084 são do IronJacamar (pool WildFly): incapaz de entregar/criar conexão.
    // Erros de SQL (constraint, sintaxe) são tratados à parte.
    pattern: /IJ000453.*(?:FluigDS|jdbc)|IJ031084.*Unable to create connection|Communications link failure|CannotGetJdbcConnection|No operations allowed after connection closed|Could not open (?:JDBC |JPA )?connection|Could not (?:open|get) .*(?:JDBC|hibernate|datasource).*connection|JDBCConnectionException|The connection is closed|ORA-12(?:17|70|05)|Connection (?:refused|timed out|reset).*(?:jdbc|sqlserver|oracle|postgres|datasource|FluigDS)/i,
    hint: "O pool de conexões do WildFly (IronJacamar) não consegue entregar ou criar conexões com o banco (datasource FluigDS/FluigDSRO). Causa mais comum: banco parado ou inacessível por rede/firewall. Verifique a disponibilidade do banco e a conectividade do servidor do Fluig até o host/porta do datasource.",
    reference: "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56867178113683-Fluig-Plataforma-CON-Perda-de-conex%C3%A3o-com-o-banco-de-dados",
    kbQuery: "could not open connection pool de conexões",
    checks: [
      "Confirme que o serviço do banco está no ar e aceitando conexões a partir do próprio servidor do Fluig (não só da sua máquina).",
      "Teste a porta: Test-NetConnection <host-do-banco> -Port <porta> (Windows) ou telnet <host> <porta> (Linux). Timeout = banco inacessível ou firewall.",
      "Confira host, porta e nome da instância na connection-url do datasource (standalone.xml ou domain.xml). A porta pode ter mudado se for instância nomeada do SQL Server com porta dinâmica.",
      "Verifique se houve mudança de firewall, VLAN ou IP no servidor de banco.",
      "Confira o max-pool-size do datasource: sob carga, um pool pequeno gera espera por conexão.",
    ],
  },
  {
    id: "db-async-duplicate-benign",
    title: "Chave duplicada em tabela de operação assíncrona (geralmente inofensivo)",
    severity: "baixa",
    // Violação de PK em tabelas que o Fluig alimenta por fila ASSÍNCRONA, onde a mesma chave
    // pode ser inserida em paralelo: FLUIG_RUNTIMEDATA (cache de alertas/traduções) e
    // HISTOR_ACES (histórico de acesso/hit a documento, via asyncHitDocument). São regra de
    // negócio e NÃO afetam o produto. Pega o nome da tabela junto de uma violação de PK.
    pattern: /FLUIG_RUNTIMEDATA|HISTOR_ACES|pk_HISTOR_ACES|UpdateDocumentHits|asyncHitDocument/i,
    hint: "Chave duplicada em tabela que o Fluig alimenta por fila assíncrona (ex.: FLUIG_RUNTIMEDATA = cache de alertas/traduções; HISTOR_ACES = histórico de acesso a documentos). Sob concorrência, a mesma chave pode ser inserida em paralelo e o banco rejeita a segunda — é regra de negócio e, em geral, NÃO afeta o funcionamento do produto (o documento é acessado normalmente; só o registro assíncrono colide). Trate como ruído a menos que haja impacto funcional concreto. As mensagens se acumulam quando o usuário faz várias ações num mesmo módulo em pouco tempo (fila de execução em segundo plano); a FLUIG_RUNTIMEDATA guarda cache de alertas, traduções, início e atualizações. (Orientação do time de suporte Fluig.)",
    checks: [
      "Confirme se há impacto funcional real (algo deixou de funcionar) ou se são apenas mensagens acumuladas no log do banco.",
      "Para a FLUIG_RUNTIMEDATA, se for só ruído: faça o backup do banco de dados e então um truncate na tabela para limpar os registros antigos.",
      "Verifique se o parâmetro \"Is Read Committed Snapshot On\" está ativado na configuração do banco (SQL Server).",
      "Revise customizações que usam os usuários fluigds/fluigdsro.",
      "Reavalie o tamanho do pool de conexões (ver o artigo \"Could not open connection\" na Central de Atendimento).",
    ],
  },
  {
    id: "db-constraint-violation",
    title: "Violação de constraint no banco (chave duplicada/integridade)",
    severity: "media",
    // SQL Server 2627/2601 = UNIQUE/PK duplicada; 547 = foreign key; SQLState 23000 = integridade;
    // ORA-00001 = unique Oracle; Postgres "duplicate key".
    pattern: /SQL Error: 26(?:27|01)|SQL Error: 547|SQLState: 23000|ORA-00001|duplicate key value|Violation of (?:UNIQUE|PRIMARY) KEY|ConstraintViolationException|DataIntegrityViolation/i,
    hint: "O banco rejeitou uma gravação por violar uma restrição (chave única/primária duplicada ou integridade referencial). Em geral é a aplicação/customização tentando inserir um registro que já existe, não um problema do banco em si.",
    kbQuery: "desenvolvimento de datasets",
    checks: [
      "Veja na linha do log qual tabela/constraint foi violada (a mensagem costuma trazer o nome).",
      "Identifique a operação que disparou a gravação: evento, dataset, processo ou integração.",
      "Verifique se há reprocessamento/duplicidade de chamada (a mesma ação rodando duas vezes).",
      "Se vier de customização, revise a lógica que monta a chave antes de inserir.",
    ],
  },
  {
    id: "port-in-use",
    title: "Conflito de porta na inicialização",
    severity: "alta",
    pattern: /Address already in use|bind.*(?:failed|in use)|BindException/i,
    hint: "Uma porta necessária já está em uso. Verifique se há outra instância do Fluig ou outro serviço ocupando a porta.",
    reference: "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56867223598867-Fluig-Plataforma-CON-Mensagem-Address-already-in-use-no-log",
    kbQuery: "portas e endereços",
  },
  {
    id: "update-failed",
    title: "Falha na execução de updates (atualização)",
    severity: "alta",
    pattern: /Update \d+ Failed|ERROR EXECUTING UPDATES|EXECUTION FAIL/i,
    hint: "Um update de banco falhou durante a inicialização. A inicialização pode ter sido interrompida; verifique o update indicado.",
    reference: "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891239427219-Fluig-Plataforma-ARQ-Como-resolver-os-erros-Update-10007-Failed-ERROR-EXECUTING-UPDATES",
  },
  {
    id: "rest-client-500",
    title: "FLUIG_REST_CLIENT_500 antes da inicialização completa",
    severity: "media",
    pattern: /FLUIG_REST_CLIENT_500/i,
    hint: "Serviço interno ainda não disponível no momento da chamada. Comum durante a subida; só é problema se persistir após a inicialização completa.",
    reference: "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891201322003-Fluig-Plataforma-CON-Mensagem-FLUIG-REST-CLIENT-500-no-log-antes-da-inicializa%C3%A7%C3%A3o-da-plataforma",
  },
  {
    id: "rest-client-401",
    title: "FLUIG_REST_CLIENT_401 (acesso não autorizado entre serviços)",
    severity: "media",
    pattern: /FLUIG_REST_CLIENT_401|401 Unauthorized/i,
    hint: "Chamada interna recusada por autorização. Verifique se o servidor alcança a própria URL do Fluig e as credenciais internas.",
    reference: "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56890651225619-Fluig-Plataforma-CON-Erro-401-Unauthorized-ao-tentar-acessar-recursos-do-menu-Solu%C3%A7%C3%B5es",
  },
  {
    id: "out-of-memory",
    title: "Falta de memória (OutOfMemory / Metaspace)",
    severity: "alta",
    pattern: /OutOfMemoryError|Java heap space|Metaspace|GC overhead limit exceeded/i,
    hint: "Esgotamento de memória da JVM. Confira -Xmx e MetaspaceSize no standalone.conf frente à RAM da máquina e à carga.",
    kbQuery: "consumo de memória",
    checks: [
      "Verifique -Xmx e MaxMetaspaceSize no standalone.conf e compare com a RAM física da máquina.",
      "Identifique se o erro é 'Java heap space' (aumentar -Xmx) ou 'Metaspace' (aumentar MaxMetaspaceSize) — são limites diferentes.",
      "Correlacione o horário do OutOfMemory com picos de uso ou uma operação específica (dataset/relatório pesado).",
      "Confira o dimensionamento recomendado para o número de usuários do ambiente.",
    ],
  },
  {
    id: "md5-login-disabled",
    title: "Tentativa de login MD5 com autenticação MD5 desabilitada",
    severity: "baixa",
    pattern: /senha em MD5.*n[ãa]o est[áa] habilitado/i,
    levels: ["WARN"],
    hint: "Cliente/integração tentando autenticar em MD5, que está desabilitado para a empresa. Geralmente é configuração do integrador, não falha do servidor.",
  },

  // ---- Dicionário de Logs e páginas de performance (TDN) ----
  {
    id: "custom-event-error",
    title: "Erro em evento customizado do cliente",
    severity: "media",
    // "Erro ao executar (o) evento X do processo": mesma falha registrada pelo WorkflowEngine/WorkflowBO
    // quando o evento customizado de processo lança exceção (ex.: beforeTaskSave com IndexOutOfBounds).
    pattern: /ERRO AO EXECUTAR SCRIPT|Executando evento :.*(?:NOK|Exception)|ScriptingLog.*(?:Erro|Exception)|Erro ao executar (?:o )?evento (?:\w+ )?do processo/i,
    hint: "Um evento/customização do cliente lançou erro. Verifique o evento e a linha citada no log (o Fluig costuma indicar o número da linha do script).",
    kbQuery: "desenvolvimento de eventos",
    checks: [
      "Identifique no log o nome do evento e o número da linha do script indicados na exceção.",
      "Abra o evento correspondente (formulário, processo ou global) e revise a linha citada.",
      "Reproduza a ação que dispara o evento em homologação para confirmar o erro.",
    ],
  },
  {
    id: "impersonation-denied",
    title: "Acesso negado por falta de permissão de personificação",
    severity: "media",
    pattern: /sem permiss[ãa]o de personifica|FDNAccessDeniedException.*personifica/i,
    hint: "Integração tentou personificar um usuário sem permissão. Em OAuth application, no usuário aplicativo, habilite \"Permitir impersonalização\".",
    kbQuery: "personificação",
    checks: [
      "No cadastro do OAuth application, confirme se o usuário aplicativo tem \"Permitir impersonalização\" habilitado.",
      "Verifique qual usuário a integração está tentando personificar e se ele existe e está ativo.",
      "Confira se a chamada envia o header/parâmetro de personificação conforme a documentação de autorização REST.",
    ],
  },
  {
    id: "dataset-script-error",
    title: "Erro na execução do script de um dataset",
    severity: "media",
    pattern: /N[ãa]o foi poss[íi]vel executar script do dataset|Unable to run the dataset script|CustomizedDatasetBuilder.*(?:Exception|Erro)/i,
    hint: "Um dataset customizado lançou erro ao executar. A causa costuma estar na exceção logo abaixo (método inexistente, valor nulo, tipo Java incorreto).",
    kbQuery: "construção do dataset avançado",
    checks: [
      "Abra o evento no Explorador e leia a exceção e o \"Caused by\" do stack trace.",
      "Identifique o dataset (nome aparece na mensagem ou nas linhas de ScriptingLog vizinhas, use Ver contexto).",
      "Revise o script do dataset na linha indicada e teste com os mesmos filtros em homologação.",
    ],
  },
  // ---- Customizações (regras oficiais do repositório TOTVS "fluig-agent-skills", licença MIT) ----
  {
    id: "deploy-xml-doctype",
    title: "Deploy de widget/layout recusado: XML com <!DOCTYPE>",
    severity: "alta",
    // O parser XML do Fluig roda com proteção contra XXE (disallow-doctype-decl): qualquer
    // <!DOCTYPE> no web.xml ou jboss-web.xml faz o deploy inteiro falhar com unableToParseFile.
    pattern: /wcmapplicationcenter\.unableToParseFile|DOCTYPE is disallowed|disallow-doctype-decl/i,
    hint: "O Fluig não conseguiu ler um descritor XML do artefato. Segundo a documentação oficial das Agent Skills da TOTVS, o parser do Fluig bloqueia <!DOCTYPE> (proteção contra XXE): uma declaração DOCTYPE no web.xml ou no jboss-web.xml quebra o deploy do artefato inteiro.",
    reference: "https://github.com/totvs/fluig-agent-skills/blob/main/context/architecture.md",
    kbQuery: "empacotamento web WEB-INF jboss-web.xml DOCTYPE",
    checks: [
      "No pacote do widget ou layout, abra src/main/webapp/WEB-INF/web.xml e jboss-web.xml.",
      "Remova qualquer linha <!DOCTYPE ...> dos dois arquivos (o conteúdo de referência oficial não tem DOCTYPE).",
      "Confira se o context-root do jboss-web.xml é /<application.code> do application.info.",
      "Gere o pacote de novo e refaça o deploy em homologação.",
    ],
  },
  {
    id: "dataset-server-values-field",
    title: "Dataset no servidor lendo o resultado como objeto (values[i].coluna)",
    severity: "media",
    // No Rhino, DatasetFactory.getDataset devolve um DatasetVO; values é array de arrays Java
    // (Object[]), sem propriedades nomeadas: row.coluna lança este InternalError.
    pattern: /Java class "\[Ljava\.lang\.Object;" has no public instance field or method named/i,
    hint: "Um script do servidor (dataset ou evento) leu o resultado de DatasetFactory.getDataset como se fosse JSON do navegador (result.values[i].coluna). No servidor (Rhino) o retorno é um objeto Java: leia com result.getValue(i, \"coluna\") percorrendo result.rowsCount.",
    reference: "https://github.com/totvs/fluig-agent-skills/blob/main/context/architecture.md",
    kbQuery: "DatasetFactory getDataset getValue rowsCount servidor",
    checks: [
      "Use Ver contexto no Explorador para achar o dataset ou evento e a linha do erro.",
      "Troque o acesso values[i].coluna por result.getValue(i, \"coluna\"), iterando até result.rowsCount.",
      "Teste o dataset em homologação (DevTools › Dataset) com os mesmos filtros.",
    ],
  },
  {
    id: "script-compile-failed",
    title: "Script de customização não compilou",
    severity: "media",
    // Mensagem do próprio Fluig quando um evento (processo, formulário, global) não compila. O motivo
    // vem na "Caused by: ...CustomizationException: <mensagem do compilador> (<evento>#<linha>)".
    // Erro de sintaxe típico de ES6 fica com a regra "rhino-es6-syntax" (exclude), para não repetir.
    pattern: /N[ãa]o foi poss[íi]vel compilar os scripts para customiza[çc][ãa]o/i,
    exclude: RHINO_ES6_MESSAGE,
    hint: "O Fluig não conseguiu compilar um script de customização (evento de processo, de formulário ou global), então o evento não roda. O motivo e o local estão na linha \"Caused by: ...CustomizationException\", no formato mensagem do compilador (evento#linha), por exemplo \"Invalid return (afterTaskCreate#48)\".",
    reference: "https://tdn.totvs.com/display/fluig/Eventos+de+Processos",
    referenceTitle: "Eventos de Processos",
    kbQuery: "eventos de processos",
    checks: [
      "Abra o evento no Explorador e leia a linha \"Caused by: ...CustomizationException\": ela traz a mensagem do compilador e o evento#linha.",
      "Abra o script desse evento no processo (ou formulário) e revise a linha indicada e as linhas logo acima.",
      "Depois de corrigir, repita em homologação a ação que dispara o evento (ex.: criar a tarefa, no afterTaskCreate) e confira se a mensagem some do log.",
    ],
  },
  {
    id: "rhino-es6-syntax",
    title: "Sintaxe não suportada pelo Rhino em script do servidor",
    severity: "media",
    // Erros de compilação do motor Rhino com as mensagens típicas de sintaxe fora do ES5 (scripts
    // server-side: datasets, eventos de formulário, de processo e globais). Só essas mensagens: outro
    // erro do Rhino (ex.: "Invalid return", EcmaError em tempo de execução) não é sintaxe ES6.
    pattern: RHINO_ES6_MESSAGE,
    hint: "Um script do servidor não compilou no Rhino. Datasets e eventos de formulário, processo e globais rodam em ES5: const/let, arrow functions (=>), template literals (`...`), classes e desestruturação não são aceitos. Use var e function.",
    reference: "https://github.com/totvs/fluig-agent-skills/blob/main/context/architecture.md",
    kbQuery: "runtime de scripting Rhino ES5 dataset eventos",
    checks: [
      "Identifique o script e a linha indicados na exceção (Ver contexto ajuda).",
      "Procure no script por const, let, =>, crases (`) e class; troque por var e function.",
      "Lembre que eventos client-side do formulário (beforeSendValidate, beforeMovementOptions) rodam no navegador e aceitam ES6; os server-side, não.",
    ],
  },
  // ---- Mapeadas dos logs reais (erros sem regra mais frequentes em 33 logs, jan/2027) ----
  // Fato que a própria mensagem informa + como investigar; referência oficial só quando existe.
  {
    id: "script-runtime-error",
    title: "Erro em tempo de execução num script do cliente",
    severity: "media",
    // Motor JavaScript do servidor (Rhino): valor indefinido/nulo, função inexistente, conversão de
    // texto para número. Eventos já reconhecidos como evento de processo ou dataset ficam nas regras deles.
    pattern: /(?:TypeError|ReferenceError|InternalError): (?:Cannot (?:call method|read property|set property|convert)|"?[\w$.]+"? is not (?:defined|a function)|[\w$."]+ (?:is|has) (?:undefined|null|no )|Java class)|org\.mozilla\.javascript\.(?:internal\.)?EcmaError|JavaException: java\.lang\.NumberFormatException|NumberFormatException: For input string: "(?:undefined|null|NaN)"/i,
    exclude: /ERRO AO EXECUTAR SCRIPT|Executando evento :.*(?:NOK|Exception)|N[ãa]o foi poss[íi]vel executar script do dataset|has no public instance field or method named/i,
    hint: "Um script do cliente (evento de processo ou de formulário, condição de gateway, dataset ou evento global) falhou enquanto rodava. A mensagem do motor JavaScript diz o que aconteceu: \"Cannot call method \\\"trim\\\" of undefined\" é um valor indefinido usado como texto; \"For input string: \\\"undefined\\\"\" é o texto \"undefined\" convertido para número.",
    reference: "https://tdn.totvs.com/display/fluig/Desenvolvimento+de+Eventos",
    referenceTitle: "Desenvolvimento de Eventos",
    kbQuery: "desenvolvimento de eventos",
    checks: [
      "Abra o evento no Explorador: a categoria e a linha \"Caused by\" indicam de onde veio (BpmnConditionTaskJob é condição de gateway; ScriptingLog é log de script; \"(evento#linha)\" traz o evento e a linha).",
      "No script, confira de onde vem o valor citado (campo de formulário vazio, retorno de dataset sem linhas, parâmetro não informado) e trate o caso vazio antes de usar.",
      "Repita a ação em homologação com os mesmos dados para confirmar a correção.",
    ],
  },
  {
    id: "soap-ws-login-failed",
    title: "Chamada aos Web Services SOAP recusada por login inválido",
    severity: "media",
    // SecureWebService ("Falha na autenticação") e DocumentService/DatasetService ("Falha de login.").
    pattern: /(?:Falha na autentica[çc][ãa]o: javax\.servlet\.ServletException:|Falha de login\.) UT010031: Login failed/i,
    hint: "Uma chamada aos Web Services SOAP do Fluig foi recusada porque o usuário ou a senha enviados não autenticaram (UT010031: Login failed). Chamadas repetidas em intervalo fixo indicam uma integração (ERP, script, rotina agendada) com credencial errada.",
    reference: "https://tdn.totvs.com/pages/viewpage.action?pageId=662867789",
    referenceTitle: "Documentação dos Web Services",
    kbQuery: "web services soap autenticação usuário senha",
    checks: [
      "Veja o horário e a frequência no histograma: chamadas em intervalo fixo apontam para uma integração ou rotina agendada.",
      "Na integração que chama o Fluig, confira o usuário e a senha configurados e teste o mesmo login no portal.",
      "Confirme se o usuário está ativo e não bloqueado no Fluig.",
    ],
  },
  {
    id: "login-failed-generic",
    title: "Tentativa de login recusada",
    severity: "baixa",
    pattern: /null: javax\.security\.auth\.login\.FailedLoginException/i,
    hint: "O servidor recusou uma tentativa de login e o log não traz o motivo (FailedLoginException sem mensagem). Tentativas repetidas em intervalo fixo indicam uma integração ou rotina com credencial errada; esparsas, usuários.",
    kbQuery: "login usuário senha autenticação",
    checks: [
      "Veja no histograma se as tentativas se repetem em intervalo fixo (integração) ou são esparsas (usuários).",
      "Procure no Explorador, no mesmo horário, a chamada que tentou autenticar (ex.: Web Services SOAP, API REST).",
    ],
  },
  {
    id: "client-connection-closed",
    title: "Conexão encerrada pelo navegador antes do fim da resposta",
    severity: "baixa",
    // Undertow/WildFly ao escrever numa conexão que o outro lado (navegador, proxy) já fechou.
    pattern: /(?:StreamControlWCM failed|WebStream|Exception handling request to)[^\n]*(?:Broken pipe|UT010019: Response already commited|An established connection was aborted|Connection reset by peer)|^Broken pipe: java\.io\.IOException: Broken pipe/im,
    hint: "O Fluig tentou enviar uma resposta (página, arquivo, imagem) numa conexão que o navegador ou o proxy já tinha encerrado, por exemplo ao trocar de página, fechar a aba ou cancelar um download. Isolado, não indica falha do Fluig; em volume alto junto com lentidão, olhe a demora das respostas.",
    kbQuery: "lentidão na plataforma",
    checks: [
      "Compare o horário com as Operações lentas e com a lentidão relatada: se coincidem, a demora é a causa e este erro é consequência.",
      "Se houver proxy reverso ou balanceador, confira o tempo limite de resposta configurado nele.",
    ],
  },
  {
    id: "request-no-permission",
    title: "Usuário sem permissão para consultar a solicitação",
    severity: "baixa",
    pattern: /Usu[áa]rio sem permiss[ãa]o para consultar esta solicita[çc][ãa]o/i,
    hint: "O usuário tentou abrir ou movimentar uma solicitação sem permissão: ele não participou dela, não é requisitante, responsável nem gestor, ou a solicitação já foi movida por outro usuário.",
    reference: "https://centraldeatendimento.totvs.com/hc/pt-br/articles/33698918540567-Fluig-Plataforma-BPM-Usu%C3%A1rio-sem-permiss%C3%A3o-n%C3%A3o-consegue-assumir-tarefa",
    referenceTitle: "Fluig - Plataforma - BPM - Usuário sem permissão não consegue assumir tarefa",
    kbQuery: "usuário sem permissão não consegue assumir tarefa",
    checks: [
      "Identifique o usuário e o número da solicitação no Explorador (Ver contexto).",
      "Confira o histórico da solicitação: se ela já foi movimentada por outro usuário, o erro é esperado.",
    ],
  },
  {
    id: "task-no-longer-assigned",
    title: "Tarefa não estava mais com o usuário ao movimentar",
    severity: "baixa",
    pattern: /Esta tarefa n[ãa]o est[áa] mais sob sua responsabilidade|n[ãa]o pode se moviment\w*, pois est[áa] sob(?:re)? responsabilidade de/i,
    hint: "O usuário tentou movimentar uma tarefa que já não estava atribuída a ele: outro usuário assumiu, transferiu ou movimentou antes. É o aviso do próprio Fluig; em volume, vale conferir integrações que movimentam tarefas automaticamente.",
    kbQuery: "gestão de lista de tarefas",
    checks: [
      "Confira no histórico da solicitação quem movimentou ou assumiu a tarefa pouco antes.",
      "Se o erro vier de uma integração (usuário técnico), confira se ela usa o responsável atual da tarefa.",
    ],
  },
  {
    id: "integration-unknown-host",
    title: "Nome de servidor não encontrado (DNS) numa chamada do Fluig",
    severity: "media",
    pattern: /java\.net\.UnknownHostException/i,
    hint: "O servidor do Fluig não conseguiu resolver o nome do host chamado (DNS): a chamada não saiu do servidor. Vale para integrações de scripts e datasets e para o visualizador de documentos.",
    reference: "https://tdn.totvs.com/pages/viewpage.action?pageId=213980466",
    referenceTitle: "Considerações de DNS para a plataforma",
    kbQuery: "considerações de DNS para a plataforma",
    checks: [
      "Leia o nome do host na mensagem e teste a resolução no próprio servidor do Fluig (nslookup ou ping).",
      "Confira se o nome está correto no script, no serviço cadastrado ou na configuração da empresa.",
      "Se o host for interno, confira o DNS configurado no servidor e o arquivo hosts.",
    ],
  },
  {
    id: "user-alerts-disabled",
    title: "Notificação não enviada: usuário não quer receber",
    severity: "baixa",
    pattern: /FDNUserDoNotWantToReceiveAlertsException/i,
    hint: "O usuário desativou o recebimento deste tipo de notificação, então o Fluig registrou e não enviou. Não é falha da plataforma.",
    kbQuery: "notificações do usuário",
    checks: ["Se o usuário diz que não recebe a notificação, confira as preferências de notificação dele para o evento citado."],
  },
  {
    id: "rest-method-not-allowed",
    title: "Chamada à API REST com método HTTP não aceito",
    severity: "baixa",
    pattern: /RESTEASY003650: No resource method found for (?:GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS), return 405/i,
    hint: "Uma chamada à API REST usou um método HTTP (GET, POST...) que aquele endereço não aceita, e recebeu 405. O erro é de quem chamou (integração, widget ou script), não do Fluig.",
    reference: "https://api.fluig.com/latest/",
    referenceTitle: "Fluig API",
    kbQuery: "api rest fluig métodos",
    checks: ["Identifique o endereço chamado (Ver contexto) e confira na documentação da API o método correto para ele."],
  },
  {
    id: "form-structure-needs-version",
    title: "Formulário alterado na estrutura precisa de nova versão",
    severity: "baixa",
    pattern: /O formul[áa]rio possui altera[çc][õo]es na estrutura e precisa ter a vers[ãa]o alterada/i,
    hint: "Uma atualização do formulário mudou a estrutura (campos) sem criar uma nova versão, e o Fluig recusou a gravação. A mensagem pede para publicar como nova versão.",
    kbQuery: "versão do formulário publicação",
    checks: ["Publique o formulário alterado como nova versão (Fluig Studio ou a integração que atualiza o formulário)."],
  },
  {
    id: "datasul-4gl-program-not-found",
    title: "Integração Datasul: programa Progress não encontrado",
    severity: "media",
    pattern: /Erro de 4GL:[^\n]*was not found/i,
    hint: "O servidor Datasul (Progress) não encontrou o programa chamado pela integração. O erro vem do lado do Datasul; o Fluig só repassa a resposta.",
    kbQuery: "integração datasul",
    checks: [
      "Leia na mensagem o programa citado (ex.: sbapi/sbapiV2GestaoFornecedor.p) e o dataset ou script que chamou.",
      "Confira com a equipe do Datasul se o programa existe no PROPATH do AppServer chamado.",
    ],
  },
  {
    id: "workflow-attachment-no-permission",
    title: "Anexo da solicitação não publicado por falta de permissão",
    severity: "baixa",
    pattern: /n[ãa]o tem permiss[ãa]o de leitura no arquivo \d+ e n[ãa]o pode publicar o anexo de workflow/i,
    hint: "O usuário não tem permissão de leitura no arquivo anexado, por isso o Fluig não publicou o anexo da solicitação como documento.",
    reference: "https://tdn.totvs.com/pages/viewpage.action?pageId=860252092",
    referenceTitle: "Plataforma ❙ Regras para anexos em solicitações",
    kbQuery: "regras para anexos em solicitações",
    checks: ["Confira a permissão do usuário no documento e na pasta de destino da publicação do anexo."],
  },
  {
    id: "volume-file-not-found",
    title: "Arquivo físico de documento não encontrado no volume",
    severity: "media",
    pattern: /Error getting file \(FileManagerService\): File not found|Error replication file: File not found/i,
    hint: "O Fluig procurou no volume o arquivo físico de um documento e não encontrou. O documento existe no cadastro, mas o arquivo não está no caminho esperado.",
    kbQuery: "volume documentos arquivo físico",
    checks: [
      "Use Ver contexto para identificar o documento ou a tela que pediu o arquivo.",
      "Confira se o volume está acessível pelo servidor (caminho, montagem e permissão de leitura).",
      "Se só alguns documentos falham, compare com o backup do volume para ver se os arquivos foram apagados ou movidos.",
    ],
  },
  {
    id: "license-server-unavailable",
    title: "Servidor de licenças (License Server) sem resposta",
    severity: "alta",
    pattern: /LicenseServerException|Servidor de Licen[çc]as n[ãa]o est[áa] respondendo|Servidor LS n[ãa]o encontrado|Houve uma falha na valida[çc][ãa]o da licen[çc]a/i,
    hint: "A plataforma não conseguiu se comunicar com o servidor de licenças (License Server). A documentação oficial indica conferir o endereço e a porta configurados e se o serviço do License Server está iniciado. Sem o servidor de licenças, a plataforma tolera até 7 dias de acesso (contingência).",
    reference: "https://tdn.totvs.com/pages/viewpage.action?pageId=223920813",
    referenceTitle: "ARQ - Mensagem \"Houve uma falha na validação da licença\" ou \"Servidor LS não encontrado\" ao acessar a plataforma",
    kbQuery: "falha na validação da licença servidor LS não encontrado",
    checks: [
      "Confira o endereço e a porta do servidor de licenças configurados na plataforma (ARQ - Como configurar o servidor de licenças).",
      "Confira se o serviço do License Server está iniciado; se estava parado, inicie-o e depois reinicie os serviços da plataforma, como indica a documentação.",
      "Teste do servidor do Fluig a conexão com o endereço e a porta do License Server.",
    ],
  },
  {
    id: "realtime-down",
    title: "Serviço Realtime (notificações) fora do ar",
    severity: "media",
    pattern: /RealTime is down/i,
    hint: "A plataforma não conseguiu falar com o serviço Realtime, que entrega as notificações e atualizações em tempo real. A documentação oficial indica conferir se o serviço Realtime está iniciado e, se ele não iniciar, recriar os serviços do Fluig no sistema operacional.",
    reference: "https://tdn.totvs.com/pages/viewpage.action?pageId=198945093",
    referenceTitle: "ARQ - Erro ao enviar notificação",
    kbQuery: "erro ao enviar notificação realtime",
    checks: [
      "Confira no servidor se o serviço fluig_RealTime está iniciado.",
      "Se ele não iniciar, siga o procedimento do artigo para recriar os serviços do Fluig (nodeSetup.bat uninstall e install, na pasta de instalação).",
      "Compare o horário da primeira ocorrência com reinícios ou mudanças no servidor.",
    ],
  },
  {
    id: "service-method-not-found",
    title: "Método chamado com parâmetros que não existem (Can't find method)",
    severity: "media",
    pattern: /Can't find method [\w$.]+\(/i,
    hint: "Um script chamou um método Java (de um serviço da plataforma, de um serviço externo ou de um objeto como o dataset) com nome ou tipos de parâmetro que não batem com nenhum método existente. A documentação oficial cita parâmetros diferentes dos esperados ou serviço desatualizado (WSDL).",
    reference: "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891201510163-Fluig-Plataforma-DES-Por-que-ocorre-erro-ao-utilizar-os-servi%C3%A7os-da-plataforma-ou-externos",
    referenceTitle: "Fluig - Plataforma - DES - Por que ocorre erro ao utilizar os serviços da plataforma ou externos",
    kbQuery: "erro ao utilizar os serviços da plataforma ou externos método não existe",
    checks: [
      "Leia na mensagem o método e os tipos recebidos, ex.: addRow(object,boolean,boolean,boolean), e compare com a assinatura documentada.",
      "Se for um serviço (SOAP), atualize o serviço cadastrado no Fluig para ler o WSDL atual.",
      "No script, converta os valores para o tipo esperado antes da chamada (ex.: new java.lang.String(...), texto em vez de objeto).",
    ],
  },
  {
    id: "java-nashorn-warning",
    title: "Aviso do Java sobre o motor Nashorn",
    severity: "baixa",
    pattern: /Nashorn engine is planned to be removed from a future JDK release/i,
    hint: "Aviso do próprio Java, escrito no stderr. O Fluig usa o Rhino como motor das personalizações no servidor, não o Nashorn, então o aviso não afeta os scripts.",
    reference: "https://tdn.totvs.com/pages/viewpage.action?pageId=757236186",
    referenceTitle: "Motor de personalização Rhino",
    kbQuery: "motor de personalização rhino",
  },
  {
    id: "integration-no-route",
    title: "Servidor do Fluig sem rota de rede para o host chamado",
    severity: "media",
    pattern: /java\.net\.NoRouteToHostException/i,
    hint: "O servidor do Fluig não tem caminho de rede até o host chamado (No route to host): a chamada não chegou ao destino. Costuma ser firewall, rota ou o host desligado.",
    reference: "https://tdn.totvs.com/pages/viewpage.action?pageId=219684365",
    referenceTitle: "Considerações de Firewall para a plataforma",
    kbQuery: "considerações de firewall para a plataforma",
    checks: [
      "Identifique o host e a porta chamados (Ver contexto) e teste a conexão a partir do próprio servidor do Fluig.",
      "Confira as regras de firewall entre o servidor do Fluig e o destino.",
    ],
  },
  {
    id: "request-parameter-empty",
    title: "Requisição com parâmetro numérico vazio",
    severity: "baixa",
    pattern: /ERROR ON CONVERT PARAMETER: java\.lang\.NumberFormatException: For input string: ""/i,
    hint: "Uma requisição enviou vazio num parâmetro que o Fluig esperava numérico, e a conversão falhou. O erro é de quem chamou (tela, widget ou integração).",
    kbQuery: "parâmetros requisição documento",
    checks: ["Use Ver contexto para ver o endereço chamado e o parâmetro, e confira quem monta essa chamada."],
  },
  {
    id: "datasource-not-available",
    title: "Datasource do banco do Fluig não registrado no servidor",
    severity: "alta",
    pattern: /jdbc\/FluigDS\w* -- service jboss\.naming\.context\.java\.jdbc\.FluigDS\w*: javax\.naming\.NameNotFoundException/i,
    hint: "O datasource do banco do Fluig (jdbc/FluigDS, FluigDSRO) não estava registrado no servidor de aplicação quando foi pedido: ele não subiu. Costuma acompanhar falha de conexão com o banco na subida ou erro na configuração do datasource.",
    kbQuery: "configuração datasource banco de dados plataforma",
    checks: [
      "Procure, no início do log (subida), os erros do datasource e de conexão com o banco.",
      "Teste a conexão do servidor do Fluig com o banco (endereço, porta, usuário).",
      "Confira a configuração do datasource no domain.xml ou standalone.xml.",
    ],
  },
  {
    id: "messaging-broker-unavailable",
    title: "Serviço de mensagens interno (ActiveMQ) sem conexão",
    severity: "alta",
    pattern: /ActiveMQNotConnectedException|N[ÃA]O CONSEGUIU CRIAR FILA DE DEPLOY/i,
    hint: "O Fluig não conseguiu se conectar ao serviço de mensagens interno (ActiveMQ), usado por filas como a de deploy de componentes e o processamento assíncrono. Enquanto durar, deploys e tarefas em fila não são processados.",
    kbQuery: "serviço de mensagens activemq",
    checks: [
      "Veja se o erro aparece só na subida (o serviço ainda iniciando) ou continua depois do \"started\".",
      "Confira se as portas do serviço de mensagens não estão em uso por outro processo (ver Porta em uso, se aparecer).",
      "Se continuar depois da subida, reinicie o Fluig e acompanhe as primeiras linhas do log.",
    ],
  },
  {
    id: "pdf-css-unsupported",
    title: "Avisos do gerador de PDF: CSS não suportado",
    severity: "baixa",
    // A biblioteca openhtmltopdf escreve no stderr, e o WildFly registra cada linha como ERROR [stderr].
    pattern: /com\.openhtmltopdf\.css-parse WARNING/i,
    hint: "Avisos da biblioteca que converte páginas HTML em PDF (openhtmltopdf): ela ignora as propriedades de CSS que não suporta (box-shadow, flex, transition...). Não é falha: no máximo, o PDF sai com aparência mais simples. O volume alto vem de cada conversão repetir os mesmos avisos para cada folha de estilo.",
    kbQuery: "impressão pdf",
    checks: ["Se os PDFs gerados saem corretos, estes avisos podem ser ignorados.", "Se a aparência do PDF importa, confira o PDF gerado pela tela que dispara a conversão (o endereço da folha de estilo aparece na mensagem)."],
  },
  {
    id: "dataset-createdataset-missing",
    title: "Dataset customizado sem a função createDataset",
    severity: "media",
    pattern: /A customiza[çc][ãa]o createDataset n[ãa]o foi encontrada|M[ée]todo createDataset n[ãa]o encontrado/i,
    hint: "Um dataset customizado foi chamado, mas o Fluig não encontrou a função createDataset no script dele, então o dataset não devolve dados para quem chamou (formulário, processo, widget ou integração).",
    kbQuery: "construção do dataset avançado",
    checks: [
      "Use Ver contexto para achar o nome do dataset chamado (as linhas vizinhas costumam trazer o datasetId).",
      "No Fluig Studio, confira se o script do dataset tem a função createDataset(fields, constraints, sortFields) com esse nome exato.",
      "Depois de corrigir, exporte o dataset de novo e consulte-o pelo Painel de Controle para confirmar.",
    ],
  },
  {
    id: "workflow-move-failed",
    title: "Movimentação de solicitação falhou (mensagem genérica)",
    severity: "media",
    // Só a mensagem genérica, sozinha na linha: quando vem com a causa, as regras específicas valem.
    // Também a forma do SaveTask/WorkflowEngineService, quando o texto depois de "solicitação:" vem vazio.
    pattern: /^Erro ao movimentar atividade(?: inicial)?\.?\s*$|Erro ao movimentar a solicita[çc][ãa]o:\s*$/im,
    hint: "Mensagem genérica do Fluig quando a movimentação de uma solicitação falha. Ela não traz a causa: a causa vem nas linhas seguintes da mesma thread (evento customizado, integração, validação do formulário).",
    kbQuery: "movimentar solicitação erro",
    checks: [
      "Abra o evento no Explorador e use Ver contexto: as linhas logo depois, na mesma thread, trazem a exceção real.",
      "Se houver número de solicitação perto, pergunte ao assistente do log por ele para ver o rastro completo.",
    ],
  },
  {
    id: "form-save-failed",
    title: "Dados do formulário da solicitação não foram salvos",
    severity: "baixa",
    pattern: /Erro ao salvar dados d[eo] formul[áa]rio:/i,
    hint: "O Fluig não salvou os dados do formulário ao movimentar a solicitação. Quando a mensagem traz um aviso em HTML (\"Atenção:\"), é o texto de validação lançado pelo próprio formulário (ex.: validateForm) e mostrado ao usuário; sem texto, a causa está nas linhas seguintes.",
    kbQuery: "eventos de formulário validateForm",
    checks: [
      "Leia o texto depois de \"Erro ao salvar dados do formulário:\": se for uma mensagem de validação, o envio foi recusado pelo formulário (comportamento esperado).",
      "Se vier vazio, use Ver contexto para ler a exceção logo abaixo.",
    ],
  },
  {
    id: "controlled-copy-no-fields",
    title: "Cópia controlada: documento sem campos para atualizar",
    severity: "baixa",
    pattern: /Documento n[ãa]o possui campos para serem atualizados/i,
    hint: "Ao atualizar as propriedades de cópia controlada, o documento não tinha campos (variáveis de impressão) para atualizar. É informativo.",
    reference: "https://tdn.totvs.com/pages/viewpage.action?pageId=152802071",
    referenceTitle: "Impressão de cópia controlada",
    kbQuery: "impressão de cópia controlada variáveis",
    checks: ["Se o documento deveria trazer variáveis na cópia controlada, confira se elas foram incluídas no arquivo (Impressão de cópia controlada › Variáveis)."],
  },
  {
    id: "rest-resource-not-found",
    title: "Chamada a um endereço da API REST que não existe",
    severity: "baixa",
    pattern: /RESTEASY003210: Could not find resource for full path/i,
    hint: "Uma chamada à API REST pediu um endereço que não existe nesta instalação (404). O erro é de quem chamou (integração, widget ou script): endereço digitado errado ou de outra versão do Fluig.",
    reference: "https://api.fluig.com/latest/",
    referenceTitle: "Fluig API",
    kbQuery: "api rest fluig",
    checks: ["Leia o endereço na mensagem e confira na documentação da API da versão instalada se ele existe."],
  },
  {
    id: "thumbnail-generation-failed",
    title: "Miniatura de imagem não gerada",
    severity: "baixa",
    pattern: /Error generating Thumbnail|Error reading image: I\/O error reading PNG header|Bogus input colorspace|Error reading PNG image data/i,
    hint: "O Fluig não conseguiu ler uma imagem para gerar a miniatura (ou a foto do usuário): o arquivo está corrompido, incompleto ou usa um formato de cor que o leitor de imagens do Java não aceita (\"Bogus input colorspace\", comum em JPEG CMYK). O documento continua lá; só a miniatura fica sem imagem.",
    kbQuery: "miniatura imagem documento",
    checks: ["Identifique a imagem (Ver contexto) e abra-a num editor; salvá-la de novo em RGB (JPEG ou PNG) costuma resolver."],
  },
  {
    id: "pdf-resource-fetch-failed",
    title: "Gerador de PDF não conseguiu baixar um recurso",
    severity: "baixa",
    pattern: /com\.openhtmltopdf\.(?:exception|load) WARNING:: (?:IO problem for|Unrecognized image format|Can't read image file)/i,
    hint: "Ao converter uma página em PDF, a biblioteca openhtmltopdf não conseguiu baixar um recurso (imagem ou folha de estilo) do endereço citado, e o PDF sai sem ele. O endereço é chamado pelo próprio servidor do Fluig.",
    kbQuery: "impressão pdf",
    checks: [
      "Leia o endereço na mensagem e teste do próprio servidor do Fluig se ele responde (porta, certificado, proxy).",
      "Se o endereço usa a URL pública do Fluig, confira se o servidor consegue acessar a própria URL.",
    ],
  },
  {
    id: "ejb-concurrent-lock-timeout",
    title: "Operação esperou demais por um bloqueio interno (concurrent access timeout)",
    severity: "media",
    pattern: /WFLYEJB0228:[^\n]*concurrent access timeout on [\w/]+ - could not obtain lock/i,
    hint: "Várias operações ao mesmo tempo disputaram o mesmo componente interno do Fluig (o nome vem na mensagem, ex.: wdk/Folder ao salvar anexos), e uma delas esperou mais que o limite (ex.: 15 s) pelo bloqueio e falhou. Costuma aparecer quando uma operação demorada segura o componente enquanto outras chegam.",
    kbQuery: "lentidão na plataforma",
    checks: [
      "Veja o componente citado (wdk/Folder, wdk/Workflow...) e o horário; compare com as Operações lentas do mesmo período.",
      "Procure a operação que segurava o componente: dataset ou integração demorada, ou muitas solicitações salvando anexos na mesma pasta ao mesmo tempo.",
    ],
  },
  {
    id: "pdf-invalid-structure",
    title: "PDF com estrutura interna inválida",
    severity: "baixa",
    pattern: /Can't find the object \d+ \d+ \(origin offset \d+\)|PDFParseException: Expected 'xref' at start of table/i,
    hint: "O leitor de PDF encontrou, num arquivo enviado ao Fluig, uma referência interna a um objeto que não existe. Ele tenta contornar; se a visualização ou a cópia controlada falhar, o problema está no arquivo.",
    kbQuery: "visualizador interno pdf",
    checks: ["Identifique o documento (Ver contexto) e abra o PDF num leitor local; se falhar também, gere o PDF de novo na origem."],
  },
  {
    id: "mail-send-failed",
    title: "Falha ao enviar e-mail (endereço inválido ou SMTP)",
    severity: "baixa",
    pattern: /Falha desconhecida ao enviar email|SendFailedException|MessagingException.*(?:SMTP|mail)/i,
    hint: "O envio de e-mail falhou. \"Invalid Addresses\" indica destinatário com e-mail inválido; outras mensagens apontam para configuração ou indisponibilidade do servidor SMTP.",
    kbQuery: "configuração servidor de e-mail SMTP",
    checks: [
      "Leia o motivo no stack trace (Invalid Addresses, autenticação, conexão recusada).",
      "Para endereço inválido: confira o e-mail do usuário ou do destinatário configurado no processo.",
      "Para SMTP: confira servidor, porta e credenciais no Painel de controle e o serviço de e-mail no Monitoramento.",
    ],
  },
  {
    id: "template-render-error",
    title: "Erro em template de página, layout ou widget (FreeMarker)",
    severity: "media",
    pattern: /Error executing FreeMarker template|Syntax error in template|freemarker\.core\.\w+Exception|Error rendering Instance|Erro renderizando template freemarker/i,
    hint: "Um template (layout, widget ou página) tem erro de sintaxe ou chamou um método inexistente. A página pode abrir incompleta para o usuário.",
    kbQuery: "desenvolvimento de widgets layouts freemarker",
    checks: [
      "Identifique o template e a linha/coluna citados na mensagem (ex.: \"in line 6, column 310\").",
      "Abra o widget ou layout correspondente (aba Artefatos do Monitoramento ajuda a localizar) e revise o trecho.",
      "Reimplante o artefato corrigido em homologação e confira a página.",
    ],
  },
  {
    id: "dataset-class-not-found",
    title: "Classe não encontrada ao executar dataset",
    severity: "media",
    pattern: /Erro ao executar o dataset.*ClassNotFoundException|@ds_\w+ diz:.*ClassNotFoundException/i,
    hint: "Um dataset chamou uma classe Java que o serviço não encontrou. Verifique a dependência/biblioteca referenciada no desenvolvimento.",
    kbQuery: "construção do dataset avançado",
  },
  {
    id: "integration-service-timeout",
    title: "Timeout ao conectar a um serviço externo cadastrado",
    severity: "alta",
    pattern: /Connect to [\d.]+:\d+.*(?:Connection timed out|failed)|HttpHostConnectException/i,
    hint: "Falha de comunicação com um serviço externo cadastrado no Fluig. Verifique se o serviço está disponível e se o servidor do Fluig alcança o endereço/porta (teste via Postman/SoapUI no próprio servidor).",
    kbQuery: "timeout serviço externo conexão",
    checks: [
      "Identifique no log o endereço/porta do serviço que deu timeout (a mensagem costuma trazer o IP:porta).",
      "Do próprio servidor do Fluig, teste o alcance até esse endereço/porta (não da sua estação).",
      "Verifique se há proxy/firewall entre o Fluig e o serviço, e se o serviço externo estava no ar no horário do erro.",
      "Se a conexão for HTTPS, confira se o certificado do serviço está confiável no servidor do Fluig.",
    ],
  },
  {
    id: "war-access-denied",
    title: "Permissão negada ao copiar/implantar arquivo (apps)",
    severity: "alta",
    pattern: /AccessDeniedException.*\.(?:war|ear|jar)|exists but is read-only|FileSystemException.*(?:pageIcon|apps)/i,
    hint: "O processo não conseguiu gravar em pastas do Fluig (apps/pageIcon). Libere permissão de escrita para o usuário do serviço e verifique antivírus/backup varrendo as pastas.",
  },
  {
    id: "widget-duplicated",
    title: "Widget duplicada no deploy",
    severity: "media",
    pattern: /DuplicatedResourceException|wcmapplicationcenter\.duplicatedresource/i,
    hint: "O deploy entende que a widget já existe. Para atualizar, o nome do widget, o context-root (jboss-web.xml) e o application.code (application.info) devem ser os mesmos da widget existente e únicos.",
    kbQuery: "arquivo application.info",
  },
  {
    id: "x11-fontconfig",
    title: "Falha de fontes (X11/fontconfig) ao gerar relatório",
    severity: "media",
    pattern: /X11FontManager|FontConfiguration|libfontconfig/i,
    hint: "Geração de relatório falhou por falta de biblioteca de fontes no servidor Linux. Instale a libfontconfig1.",
    kbQuery: "desenvolvimento de relatórios",
  },
  {
    id: "native-lib-load",
    title: "Falha ao carregar biblioteca nativa (.dll/.so)",
    severity: "media",
    pattern: /UnsatisfiedLinkError|jmscapi\.dll|side-by-side|configuração lado a lado/i,
    hint: "Uma biblioteca nativa não carregou (ex.: assinatura digital). No Windows, instale o Microsoft Visual C++ Redistributable; verifique antivírus/backup varrendo as pastas do Fluig.",
  },
  {
    id: "process-manager-unresolved",
    title: "Gestor do processo não resolvido pelo mecanismo de atribuição",
    severity: "media",
    // ProcessManagerBean: o gestor do processo é definido por um mecanismo de atribuição (ex.: Papel)
    // nas propriedades do processo; a mensagem diz que o Fluig não conseguiu determinar quem é.
    pattern: /N[ãa]o foi poss[íi]vel determinar o gestor do mecanismo|N[ãa]o foi poss[íi]vel resolver de forma [áa]gil os gestores dos processos/i,
    hint: "O gestor do processo é configurado nas propriedades do processo por um mecanismo de atribuição (por exemplo, Papel). O Fluig não conseguiu determinar o gestor por esse mecanismo e passou a resolvê-lo pela forma lenta.",
    reference: "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56867186535059-Fluig-Plataforma-BPM-Como-ser-o-gestor-do-processo",
    kbQuery: "como ser o gestor do processo",
    checks: [
      "Em Processos > Configurar Processos > Propriedades > Gestor, veja qual mecanismo de atribuição e qual papel (ou usuário) estão configurados.",
      "Confira se o papel configurado como gestor existe e tem usuários ativos.",
      "Veja no log quais processos geram a mensagem (a linha seguinte costuma trazer o mecanismo) e revise o gestor de cada um.",
    ],
  },
  {
    id: "assignment-no-common-users",
    title: "Nenhum usuário em comum nos mecanismos de atribuição da tarefa",
    severity: "media",
    pattern: /N[ãa]o existem colaboradores em comum para os mecanismos de atribui[çc][ãa]o/i,
    hint: "O usuário a quem a tarefa foi atribuída não está no mecanismo de atribuição da atividade (Dicionário de Logs oficial do TOTVS Fluig).",
    reference: "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56893737551763-Fluig-Plataforma-BPM-O-que-significa-a-mensagem-Usu%C3%A1rio-XXXXXX-n%C3%A3o-est%C3%A1-apto-a-receber-a-tarefa-atividades-de-processos",
    kbQuery: "não está apto a receber a tarefa",
    checks: [
      "Identifique no log a solicitação e o usuário executor citados na mensagem.",
      "Nas propriedades da atividade atual, confira o mecanismo de atribuição e se o usuário de destino faz parte dele.",
    ],
  },
  {
    id: "ldap-invalid-credentials",
    title: "Login via LDAP/Active Directory recusado (credenciais inválidas, erro 52e)",
    severity: "media",
    pattern: /LDAP: error code 49|AcceptSecurityContext error, data 52e|Password Incorrect\/Password Required/i,
    hint: "O Active Directory recusou a combinação de usuário e senha (erro 52e, equivalente ao código 49 do LDAP). A causa documentada são dados incorretos na parametrização do LDAP (domain.xml até a 1.8, standalone.xml a partir da 2.0).",
    reference: "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891348513555-Fluig-Plataforma-CON-Erro-52e-no-login-com-protocolo-LDAP",
    kbQuery: "erro 52e no login com protocolo LDAP",
    checks: [
      "Veja se a falha é de um usuário (senha errada) ou de todos (parametrização do LDAP).",
      "Revise a configuração do LDAP no domain.xml (1.6 a 1.8) ou standalone.xml (2.0 em diante) conforme a documentação de autenticação via LDAP.",
    ],
  },
  {
    id: "invalid-security-token",
    title: "Login recusado: \"Invalid security token provided\"",
    severity: "alta",
    pattern: /Invalid security token provided/i,
    hint: "A documentação oficial relaciona o erro à configuração do login-module FoundationJwtLoginModule na tag <authentication> (domain.xml até a 1.8, standalone.xml a partir da 2.0).",
    reference: "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891336999315-Fluig-Plataforma-CON-Mensagem-Invalid-security-token-provided-ao-tentar-efetuar-login",
    kbQuery: "invalid security token provided",
    checks: [
      "Abra o domain.xml (1.6 a 1.8) ou o standalone.xml (2.0 em diante) e localize a tag <authentication>.",
      "Confira se existe o login-module com.totvs.foundation.auth.FoundationJwtLoginModule acima do login-module principal.",
    ],
  },
  {
    id: "timezone-server-db-mismatch",
    title: "Fuso horário do servidor e do banco de dados fora de sincronia",
    severity: "media",
    // Aparece no login (FoundationDatabaseServerLoginModule) e no LDAP (AbstractFoundationLdap),
    // com e sem "the": "There is no timezone for the user or tenant!" / "for user or tenant!".
    pattern: /There is no timezone for (?:the )?user or tenant/i,
    levels: ["ERROR", "WARN"],
    hint: "O Fluig não conseguiu determinar o fuso horário do usuário ou do tenant no login. Esse erro ocorre quando o fuso horário do servidor do Fluig e o do banco de dados não estão sincronizados. (Orientação do time de suporte Fluig.)",
    reference: "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891744028563-Fluig-Plataforma-CON-Hora-incorreta-no-Fluig",
    kbQuery: "hora incorreta no Fluig fuso horário do servidor",
    checks: [
      "Compare a data, a hora e o fuso do servidor do Fluig (date no Linux, tzutil /g no Windows) com os do banco (MySQL: SELECT NOW(), @@system_time_zone; SQL Server: SELECT SYSDATETIMEOFFSET(); Oracle: SELECT SYSTIMESTAMP FROM dual).",
      "Na aba Ambiente desta análise, confira o user.timezone que o Fluig registrou ao subir.",
      "Confira a opção -Duser.timezone da JVM: host.xml até a 1.8.2, standalone.conf / standalone.conf.bat a partir da 2.0.",
      "Garanta que os dois servidores sincronizam a hora pela mesma fonte (NTP).",
      "Confira se os Locais cadastrados (Painel de controle > Pessoas > Locais) têm fuso horário definido.",
    ],
  },
  {
    id: "identity-saml-login-failed",
    title: "Login via SAML recusado (usuário não encontrado no Fluig ou no Identity)",
    severity: "media",
    // FDNExceptionMapper, SecureWebService e DocumentService gravam a mesma falha; o CardService
    // costuma vir junto com "UT010031: Login failed" (genérico, fica de fora do padrão).
    pattern: /N[ãa]o foi poss[íi]vel autenticar via SAML|FDNIDPLoginException/i,
    hint: "O Fluig não conseguiu autenticar o usuário pelo Identity (SAML). Com o Fluig integrado ao Identity, o usuário precisa existir no Fluig (Painel de controle > Usuários), ter e-mail cadastrado e estar cadastrado também no Identity. (Orientação do time de suporte Fluig.)",
    checks: [
      "Com um usuário administrador, confira se o usuário existe em Painel de controle > Usuários.",
      "Confira se o usuário tem e-mail cadastrado no Fluig.",
      "Confira se o mesmo usuário (mesmo e-mail) está cadastrado no Identity.",
      "Se a falha vem de integração (webservice), veja no Explorador qual usuário a thread usou: as linhas vizinhas costumam ter \"UT010031: Login failed\".",
    ],
  },
  {
    id: "dataset-sync-already-running",
    title: "Sincronização de dataset presa (\"Já existe um processo de sincronização\")",
    severity: "media",
    pattern: /J[aá] existe um processo de sincroniza[çc][ãa]o deste dataset em execu[çc][ãa]o/i,
    hint: "A sincronização anterior do dataset não terminou e a nova não pode começar: a sincronização está presa. A documentação oficial atribui o problema à falta de timeout nos processos de sincronização, que sobrecarrega as tabelas temporárias e deixa a plataforma lenta.",
    reference: "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891202251539-Fluig-Plataforma-DES-Mensagem-no-log-Ja-existe-um-processo-de-sincroniza%C3%A7%C3%A3o-deste-dataset-em-execu%C3%A7%C3%A3o",
    kbQuery: "já existe um processo de sincronização deste dataset em execução",
    checks: [
      "Identifique o dataset no fim da mensagem (DatasetId) e veja em Operações lentas quanto tempo a sincronização dele leva.",
      "No script do dataset, confira se as chamadas que iniciam a sincronização têm timeout (ex.: timeoutService: '100', em segundos), como indica a documentação.",
      "Avalie o intervalo de sincronização: sincronizar a cada 1 hora sem timeout é o cenário descrito no artigo.",
    ],
  },
  {
    id: "dataset-no-permission",
    title: "Usuário sem permissão para consultar o dataset",
    severity: "media",
    pattern: /Usu[áa]rio sem permiss[ãa]o para consultar esse dataset/i,
    hint: "O usuário não tem permissão no formulário ligado ao dataset. A documentação cita dois cenários: consulta pelo webservice ECMDatasetService e tarefas em pool assumidas por usuários comuns. A partir da 1.7.0-200714 também existe o controle de permissões para datasets, webservices e APIs.",
    reference: "https://tdn.totvs.com/pages/viewpage.action?pageId=198955678",
    referenceTitle: "CON - Por que ocorre erro (Usuário sem Permissão) na consulta de WebService de Dataset?",
    kbQuery: "usuário sem permissão para consultar esse dataset",
    checks: [
      "Descubra qual usuário fez a consulta (thread e linhas próximas no Explorador).",
      "Na pasta do formulário, edite as propriedades e dê permissão de leitura a esse usuário (ou ao grupo dele).",
      "Na 1.7.0-200714 ou superior, confira também os recursos de permissão de datasets (Painel de controle > Permissões).",
      "Se o erro aparece ao assumir tarefa em pool, veja o artigo BPM 051 (permissão no formulário para todos os usuários do pool).",
    ],
  },
  {
    id: "api-resource-access-denied",
    title: "Acesso negado a recurso da API (permissões do recurso)",
    severity: "media",
    // "Acesso negado: GET-admin/api/v1/users" e afins. A personificação ("sem permissão de
    // personificação") tem regra própria e não tem o MÉTODO- no texto.
    pattern: /Acesso negado: (?:GET|POST|PUT|DELETE|PATCH)-[\w/{}.-]+/,
    hint: "A plataforma negou o acesso a um recurso da API pelas permissões configuradas (Painel de controle > Permissões). A documentação oficial mostra o caso de GET-admin/api/v1/users: com as permissões da subcategoria admin/api alteradas, os usuários deixam de conseguir entrar no app My Fluig (\"Não foi possível verificar os dados do servidor\").",
    reference: "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891234302739-Fluig-Plataforma-MOB-N%C3%A3o-foi-poss%C3%ADvel-verificar-os-dados-do-servidor-ao-tentar-acessar-o-My-Fluig",
    kbQuery: "acesso negado FDNAccessDeniedException permissões",
    checks: [
      "Anote o recurso negado (o texto depois de \"Acesso negado:\", ex.: GET-admin/api/v1/users).",
      "Em Painel de controle > Permissões, confira a permissão desse recurso e se a subcategoria foi alterada.",
      "Se for admin/api e o problema for o login no My Fluig, use \"Restaurar padrão\" na subcategoria admin/api, como indica o artigo.",
    ],
  },
  {
    id: "identity-ws-auth-401",
    title: "Webservice recusado pelo Identity (401 Not authorized)",
    severity: "media",
    pattern: /Error authenticateUserAuthToken:.*"errorCode"\s*:\s*401/i,
    hint: "A autenticação de uma chamada de webservice foi recusada pelo Identity. Em ambientes com Identity, o webservice deve usar a senha do Identity; segundo a documentação, senhas com caracteres especiais podem não ser interpretadas pelo WS e gerar este erro mesmo com a senha correta.",
    reference: "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56867176234899-Fluig-Plataforma-BPM-Autentica%C3%A7%C3%A3o-em-WS-com-identity",
    kbQuery: "autenticação em WS com identity",
    checks: [
      "Identifique o usuário usado na integração (quem chama o webservice).",
      "Confirme que a integração usa a senha do Identity, não a senha local da plataforma.",
      "Se a senha tiver caracteres especiais, troque por uma sem esses caracteres e teste de novo, como indica a documentação.",
    ],
  },
  {
    id: "form-file-not-found",
    title: "Formulário não encontrado no volume (formulário em branco)",
    severity: "media",
    pattern: /N[ãa]o foi poss[íi]vel renderizar a ficha/i,
    hint: "A plataforma não encontrou os arquivos do formulário no volume, e o formulário aparece em branco no processo. A documentação cita como causas mais comuns o formulário excluído do volume, o nome do arquivo alterado ou o volume indisponível.",
    reference: "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891248423955-Fluig-Plataforma-BPM-Formul%C3%A1rio-em-branco",
    kbQuery: "formulário em branco",
    checks: [
      "Veja na mensagem o caminho do arquivo que não foi encontrado.",
      "Confira se o volume está acessível no servidor e se a pasta do formulário existe.",
      "Se os arquivos sumiram, copie os arquivos CSS, JS e HTML do formulário para a pasta correspondente (clientes Cloud: enviar os arquivos ao time de Cloud).",
    ],
  },
  {
    id: "hapi-set-automatic-decision-deprecated",
    title: "Customização usa hAPI.setAutomaticDecision (depreciado)",
    severity: "baixa",
    pattern: /setAutomaticDecision que est[áa] depreciado/i,
    hint: "Uma customização de processo chama hAPI.setAutomaticDecision. A documentação da hAPI informa que o método está depreciado e sem suporte desde a atualização 1.5.9.",
    reference: "https://tdn.totvs.com/display/fluig/hAPI",
    kbQuery: "hAPI setAutomaticDecision depreciado",
    checks: [
      "Localize no código dos eventos do processo as chamadas a hAPI.setAutomaticDecision.",
      "Substitua pelo método recomendado na documentação da hAPI.",
    ],
  },
];

const SLOW_HIGH_SECONDS = 60; // acima de 1 min: severidade alta
/** Sufixo interno da chave das operações ainda em execução (não aparece na tela). */
const RUNNING_SUFFIX = "#em-execucao";

export type SlowOperation = {
  /** Operação/dataset mais lento observado. */
  name: string;
  /** Tipo (sincronização, processo, dataset, consulta...), para explicar o que costuma indicar. */
  kind?: SlowKind;
  /** Ainda em execução ("ja esta sendo executado por N segundos"). */
  running?: boolean;
  /** Datasets envolvidos (dos parâmetros), do mais demorado para o menos. */
  datasets?: { name: string; count: number; maxSeconds: number }[];
  /** Threads em que a operação rodou (para seguir no log). */
  threads?: string[];
  /** Processos de workflow envolvidos (Process id dos parâmetros). */
  processes?: string[];
  maxSeconds: number;
  count: number;
  severity: Severity;
  firstLine: number;
  /** Soma dos tempos de todas as ocorrências (tempo total perdido nesta operação). */
  totalSeconds?: number;
  firstEpochMs?: number;
  lastEpochMs?: number;
};

export type IssueFinding = {
  issue: KnownIssue;
  count: number;
  firstLine: number;
  firstEpochMs: number;
  lastEpochMs: number;
  /** Trecho representativo (primeira ocorrência), para evidência. */
  sample: string;
};

/**
 * Casa os eventos contra o catálogo. Um evento pode disparar mais de um problema.
 * Retorna os achados ordenados por severidade e frequência.
 */
export function detectKnownIssues(events: LogEvent[]): IssueFinding[] {
  const found = new Map<string, IssueFinding>();

  for (const e of events) {
    const haystack = e.detail ? `${e.message}\n${e.detail}` : e.message;
    for (const issue of KNOWN_ISSUES) {
      if (issue.levels && !issue.levels.includes(e.level as "ERROR" | "FATAL" | "WARN")) continue;
      if (!issueMatches(issue, haystack)) continue;
      const hit = found.get(issue.id);
      if (hit) {
        hit.count++;
        hit.firstEpochMs = Math.min(hit.firstEpochMs, e.epochMs);
        hit.lastEpochMs = Math.max(hit.lastEpochMs, e.epochMs);
      } else {
        found.set(issue.id, {
          issue,
          count: 1,
          firstLine: e.line,
          firstEpochMs: e.epochMs,
          lastEpochMs: e.epochMs,
          sample: e.message.slice(0, 300),
        });
      }
    }
  }

  return finalizeFindings([...found.values()]);
}

const SEVERITY_RANK: Record<Severity, number> = { alta: 0, media: 1, baixa: 2 };

/**
 * Pós-processa os achados: suprime duplicatas quando um problema mais específico cobre o
 * mesmo evento de um genérico, e ordena por severidade e frequência.
 */
function finalizeFindings(findings: IssueFinding[]): IssueFinding[] {
  const ids = new Set(findings.map((f) => f.issue.id));
  const suppressed = new Set<string>();

  // A violação de constraint benigna (tabela assíncrona: FLUIG_RUNTIMEDATA, HISTOR_ACES)
  // substitui o alerta genérico de violação de constraint, para não mostrar os dois para o
  // mesmo erro — é o padrão dominante no Fluig. O detalhe das tabelas fica no achado benigno.
  if (ids.has("db-async-duplicate-benign")) suppressed.add("db-constraint-violation");

  // Solr/Indexer fora do ar aparece como "Connection refused" (porta 8983) e dispara, por
  // tabela, falsos positivos de "conexão com banco" e "timeout de serviço externo". Quando a
  // causa do Indexer está presente, ela é a classificação correta: suprime os genéricos.
  if (ids.has("indexer-solr-down")) {
    suppressed.add("db-connection-lost");
    suppressed.add("integration-service-timeout");
  }

  return findings
    .filter((f) => !suppressed.has(f.issue.id))
    .sort((a, b) => SEVERITY_RANK[a.issue.severity] - SEVERITY_RANK[b.issue.severity] || b.count - a.count);
}

/**
 * Versão incremental de detectKnownIssues: para streaming de arquivos grandes, alimente
 * cada evento com feed(); result() devolve os achados ordenados. Assim a detecção cobre
 * TODOS os erros do arquivo, não só os primeiros retidos para exibição.
 */
type SlowStats = {
  maxSeconds: number;
  count: number;
  firstLine: number;
  totalSeconds: number;
  firstEpochMs: number;
  lastEpochMs: number;
  running?: boolean;
  datasets?: Record<string, { count: number; maxSeconds: number }>;
  threads?: string[];
  processes?: string[];
};

const MAX_LIST = 10;
function addTo(list: string[] | undefined, v: string | null): string[] | undefined {
  if (!v) return list;
  const out = list ?? [];
  if (!out.includes(v) && out.length < MAX_LIST) out.push(v);
  return out;
}
function addDataset(st: SlowStats, name: string | null, seconds: number) {
  if (!name) return;
  st.datasets ??= {};
  const d = st.datasets[name];
  if (d) {
    d.count++;
    d.maxSeconds = Math.max(d.maxSeconds, seconds);
  } else if (Object.keys(st.datasets).length < 30) st.datasets[name] = { count: 1, maxSeconds: seconds };
}
function mergeStats(into: SlowStats, v: SlowStats) {
  into.maxSeconds = Math.max(into.maxSeconds, v.maxSeconds);
  into.count += v.count;
  // Soma em outra ordem: pode diferir da leitura contínua só na última casa decimal (exibida arredondada).
  into.totalSeconds += v.totalSeconds;
  into.firstEpochMs = Math.min(into.firstEpochMs, v.firstEpochMs);
  into.lastEpochMs = Math.max(into.lastEpochMs, v.lastEpochMs);
  into.running = into.running || v.running;
  for (const t of v.threads ?? []) into.threads = addTo(into.threads, t);
  for (const p of v.processes ?? []) into.processes = addTo(into.processes, p);
  for (const [name, d] of Object.entries(v.datasets ?? {})) {
    into.datasets ??= {};
    const cur = into.datasets[name];
    if (cur) {
      cur.count += d.count;
      cur.maxSeconds = Math.max(cur.maxSeconds, d.maxSeconds);
    } else into.datasets[name] = { ...d };
  }
}

/** Estado do acumulador de um trecho do log, enviável entre processos (Web Worker). */
export type IssuePartial = {
  found: (Omit<IssueFinding, "issue"> & { id: string })[];
  slow: [string, SlowStats][];
};

export function createIssueAccumulator() {
  const found = new Map<string, IssueFinding>();
  // Operações lentas (JSChronos), agregadas por nome: maior tempo, contagem, datasets e threads.
  const slow = new Map<string, SlowStats>();
  // Última operação lenta de cada thread: a linha seguinte ("params: ..." ou "Fim da sincronização
  // do Dataset") traz o dataset envolvido e é ligada a ela.
  const lastByThread = new Map<string, { name: string; seconds: number }>();

  function feedSlow(e: LogEvent) {
    const hit = parseSlow(e.message);
    if (!hit) {
      const last = lastByThread.get(e.thread);
      if (!last) return;
      const params = parseParams(e.message);
      const synced = params ? null : parseSyncEnd(e.message);
      if (!params && !synced) return;
      const st = slow.get(last.name);
      if (st) {
        addDataset(st, params?.dataset ?? synced, last.seconds);
        st.processes = addTo(st.processes, params?.process ?? null);
      }
      lastByThread.delete(e.thread);
      return;
    }
    const kind = slowKind(hit.name);
    // "Ainda rodando" só é registrado pelo Fluig depois de um bom tempo: entra sempre.
    if (!hit.running && !(hit.seconds > slowThreshold(kind))) return;
    // Em execução e concluída são situações diferentes (thread presa x execução demorada): entradas separadas.
    const name = detach(hit.running ? `${hit.name}${RUNNING_SUFFIX}` : hit.name);
    // Em DatasetFactory.getDataset.<id>, o dataset é o próprio nome.
    const dataset = hit.dataset ?? (kind === "consulta" ? (/getDataset\.([\w.$-]+)/.exec(hit.name)?.[1] ?? null) : null);
    let st = slow.get(name);
    if (!st) {
      st = { maxSeconds: hit.seconds, count: 0, firstLine: e.line, totalSeconds: 0, firstEpochMs: e.epochMs, lastEpochMs: e.epochMs };
      slow.set(name, st);
    }
    st.maxSeconds = Math.max(st.maxSeconds, hit.seconds);
    st.count++;
    // Avisos repetidos de uma operação ainda rodando medem a MESMA execução: não somam no total.
    if (!hit.running) st.totalSeconds += hit.seconds;
    st.firstEpochMs = Math.min(st.firstEpochMs, e.epochMs);
    st.lastEpochMs = Math.max(st.lastEpochMs, e.epochMs);
    if (hit.running) st.running = true;
    addDataset(st, dataset, hit.seconds);
    st.threads = addTo(st.threads, hit.thread ?? (e.thread && !e.thread.startsWith("JSChronos.") ? e.thread : null));
    st.processes = addTo(st.processes, hit.process);
    if (lastByThread.size > 5000) lastByThread.clear();
    if (!hit.running && !dataset) lastByThread.set(e.thread, { name, seconds: hit.seconds });
  }

  /** Tudo o que o monitor registrou, da mais lenta para a menos (separado em lentas e atenção abaixo). */
  function allSlow(): SlowOperation[] {
    return [...slow.entries()]
      .map(([key, v]) => ({
        name: key.endsWith(RUNNING_SUFFIX) ? key.slice(0, -RUNNING_SUFFIX.length) : key,
        kind: slowKind(key),
        running: !!v.running,
        maxSeconds: Math.round(v.maxSeconds),
        count: v.count,
        firstLine: v.firstLine,
        totalSeconds: Math.round(v.totalSeconds),
        firstEpochMs: v.firstEpochMs,
        lastEpochMs: v.lastEpochMs,
        datasets: Object.entries(v.datasets ?? {})
          .map(([dsName, d]) => ({ name: dsName, count: d.count, maxSeconds: Math.round(d.maxSeconds) }))
          .sort((x, y) => y.maxSeconds - x.maxSeconds || y.count - x.count),
        threads: v.threads ?? [],
        processes: v.processes ?? [],
        severity: (v.maxSeconds >= SLOW_HIGH_SECONDS ? "alta" : "media") as Severity,
      }))
      .sort((a, b) => b.maxSeconds - a.maxSeconds);
  }

  return {
    /** Eventos INFO: só o que interessa às operações lentas (o JSChronos e o fim da sincronização). */
    feedInfo(e: LogEvent) {
      if (mayBeSlow(e.message) || lastByThread.has(e.thread)) feedSlow(e);
    },
    feed(e: LogEvent) {
      feedSlow(e);
      const haystack = e.detail ? `${e.message}\n${e.detail}` : e.message;
      for (const issue of KNOWN_ISSUES) {
        if (issue.levels && !issue.levels.includes(e.level as "ERROR" | "FATAL" | "WARN")) continue;
        if (!issueMatches(issue, haystack)) continue;
        const hit = found.get(issue.id);
        if (hit) {
          hit.count++;
          hit.firstEpochMs = Math.min(hit.firstEpochMs, e.epochMs);
          hit.lastEpochMs = Math.max(hit.lastEpochMs, e.epochMs);
        } else {
          found.set(issue.id, {
            issue,
            count: 1,
            firstLine: e.line,
            firstEpochMs: e.epochMs,
            lastEpochMs: e.epochMs,
            sample: detach(e.message.slice(0, 300)),
          });
        }
      }
    },
    /** Estado deste trecho do log (análise em paralelo). O problema vai só pelo id: o catálogo é o mesmo. */
    partial(): IssuePartial {
      return {
        found: [...found.values()].map(({ issue, ...rest }) => ({ ...rest, id: issue.id })),
        slow: [...slow.entries()],
      };
    },
    /** Junta um trecho POSTERIOR a tudo o que já foi lido: primeira linha e amostra ficam do mais antigo. */
    absorb(p: IssuePartial) {
      for (const f of p.found) {
        const hit = found.get(f.id);
        if (hit) {
          hit.count += f.count;
          hit.firstEpochMs = Math.min(hit.firstEpochMs, f.firstEpochMs);
          hit.lastEpochMs = Math.max(hit.lastEpochMs, f.lastEpochMs);
        } else {
          const issue = KNOWN_ISSUES.find((i) => i.id === f.id);
          if (issue) found.set(f.id, { issue, count: f.count, firstLine: f.firstLine, firstEpochMs: f.firstEpochMs, lastEpochMs: f.lastEpochMs, sample: f.sample });
        }
      }
      for (const [name, v] of p.slow) {
        const hit = slow.get(name);
        if (hit) mergeStats(hit, v);
        else slow.set(name, structuredClone(v));
      }
    },
    result(): IssueFinding[] {
      return finalizeFindings([...found.values()]);
    },
    /** Operações lentas: em execução ou acima de 30 s ("executou por"). */
    slowOperations(): SlowOperation[] {
      return allSlow().filter(isSlowOperation);
    },
    /** Datasets e customizações que terminaram entre 5 e 30 s: atenção, sem contar como lenta. */
    slowAttention(): SlowOperation[] {
      return allSlow().filter((op) => !isSlowOperation(op));
    },
  };
}
