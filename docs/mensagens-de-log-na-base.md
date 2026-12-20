# Mensagens de log citadas na base de conhecimento

Levantamento automático na base importada (TDN + Central de Atendimento): **130 artigos** citam **264 mensagens** de erro/aviso. 47 delas já são reconhecidas por um problema conhecido do catálogo (`known-issues.ts`); as demais entram na mesma lista de **Problemas conhecidos** da Análise como **Documentadas** (citação automática, que exige a mesma mensagem no log), com o artigo como referência.

Use esta lista para escolher quais viram **problema conhecido** (com causa, gravidade e passos de investigação): vale a pena para as mensagens que variam muito entre ambientes (URLs, ids, nomes) e por isso não casam pela citação, como o caso do Solr.

Legenda: ✅ já coberta por um problema conhecido (id ao lado) · ○ só citação automática.

Gerado por script a partir da base; regenerar após reimportar a documentação.

## ARQ

- [ARQ - A plataforma reinicia intermitentemente e fica indisponível durante o tempo de reinicialização](https://tdn.totvs.com/pages/viewpage.action?pageId=190515881)
  - ○ `IJ000604: Throwable while attempting to get a new connection: null: javax.resource.ResourceException: Could not create connection`
  - ○ `com.microsoft.sqlserver.jdbc.SQLServerException: The TCP/IP connection to the host fluigdb, port 1433 has failed. Error: "connect timed out. Verify the connection properties. Make sure that an instance of SQL Server is r`
  - ○ `javax.resource.ResourceException: Could not create connection`
  - ○ `com.microsoft.sqlserver.jdbc.SQLServerException: The TCP/IP connection to the host fluigdb, port 1433 has failed. Error:`
  - ○ `connect timed out. Verify the connection properties. Make sure that an instance of SQL Server is running on the host and accepting TCP/IP connections at the port. Make sure that TCP connections to the port are not blocke`
- [ARQ - Como resolver o erro ORA-01536 indisponibilidade parcial de recursos da plataforma?](https://tdn.totvs.com/pages/viewpage.action?pageId=235327854)
  - ○ `ORA-01536: cota de espaço excedida para o tablespace 'FLUIG'`
- [ARQ - Mensagem "Atenção, não constam no banco de dados as configurações da plataforma", como resolver?](https://tdn.totvs.com/pages/viewpage.action?pageId=233765477)
  - ○ `IJ000604: Throwable while attempting to get a new connection: null: javax.resource.ResourceException: Could not create connection`
  - ○ `com.totvs.technology.wcm.WCMService$NoConfigException`
  - ○ `java.sql.SQLRecoverableException: Listener refused the connection with the following error:`
  - ○ `oracle.net.ns.NetException: Listener refused the connection with the following error:`
  - ○ `java.sql.SQLRecoverableException: Listener refused the connection with the following error: ORA-12514, TNS:listener does not currently know of service requested in connect descriptor" indicando que a instância do banco f`
  - ○ `javax.resource.ResourceException: Could not create connection`
- [ARQ - Mensagem "Houve uma falha na validação da licença" ou "Servidor LS não encontrado" ao acessar a plataforma](https://tdn.totvs.com/pages/viewpage.action?pageId=223920813)
  - ○ `Houve uma falha na validação da licença`
  - ○ `Não foi possível verificar o licenciamento do Fluig! Servidor LS não encontrado.`
  - ○ `Servidor LS não encontrado na versão 1.6.1 e superiores Figura 2 - Mensagem`
- [ARQ - Mensagem de erro após o login](https://tdn.totvs.com/pages/viewpage.action?pageId=474185765)
  - ○ `null: java.lang.NullPointerException`
  - ○ `java.lang.NullPointerException`
- [ARQ - Métodos de contorno de lentidão da plataforma da atualização 1.6 até 1.8.2](https://tdn.totvs.com/pages/viewpage.action?pageId=941662164)
  - ○ `params: [[[Ljava.lang.String;@6c45e716, [Lcom.totvs.technology.foundation.dataset.SearchConstraint;@a1b6a73, null], Thread = default task-39, datasetId = ds_RMConsulta]`
  - ○ `DatasetFactory.getDataset.ds_RMConsulta executou por 32 segundos`
  - ○ `params: [[TBC012.05, 1, T], [FIELD_NAME=COLIGADA; INITIAL_VALUE=1; FINAL_VALUE=1; CONSTRAINT_TYPE=MUST; IS_LIKE_SEARCH=false; ], null]`
  - ○ `No method was found for the WSDL operation {http://www.totvs.com/}RealizarConsultaSQLContexto.`
  - ○ `CustomizationManagerImpl.invokeFunction.createDataset ja esta sendo executado por 2211 segundos params: [[[Ljava.lang.String;@268d1e17, null, null], Thread = default task-6727, datasetId = dsDatabase]`
  - ○ `CustomizationManagerImpl.invokeFunction.createDataset ja esta sendo executado por 60 segundos params: [[[Ljava.lang.String;@7cec0760, [Lcom.totvs.technology.foundation.dataset.SearchConstraint;@64de871c, null], Thread = `
- [ARQ - Por que está ocorrendo o aviso "Diretório Físico não é um diretório válido!" ao alterar diretório do volume?](https://tdn.totvs.com/pages/viewpage.action?pageId=269436043)
  - ○ `Error adding volume: com.totvs.technology.foundation.common.exception.FDNInvalidDefaultDirException: Diretório Físico informado não esta vazio, por favor escolha outro diretório!`
- [ARQ - Por que o erro "Failed to create Solr core" está ocorrendo após utilizar a busca da plataforma?](https://tdn.totvs.com/pages/viewpage.action?pageId=268596664)
  - ○ `java.lang.IllegalArgumentException: Illegal character in path at index 29: http://172.0.0.1:8080/indexer /admin/cores?action=STATUS&core=1&indexInfo=true&wt=javabin&version=2`
  - ○ `java.net.URISyntaxException: Illegal character in path at index 29: http://172.0.0.1:8080/indexer /admin/cores?action=STATUS&core=1&indexInfo=true&wt=javabin&version=2`
- [ARQ - Por que o erro "fluig.foundation.service" está ocorrendo ao subir a plataforma?](https://tdn.totvs.com/pages/viewpage.action?pageId=301172458)
  - ○ `WFLYEJB0029: Could not restore timer from /outsourcing/totvs/fluig/appserver/domain/servers/fluig2/data/timer-service-data/fluig.foundation.service-I18N/bb38c8b4-d1db-4b49-92d1-025b980bc0bd.xml:com.ctc.wstx.exc.WstxEOFEx`
- [ARQ - Por que ocorre a mensagem de erro FileAlreadyExistsException ao iniciar a plataforma?](https://tdn.totvs.com/pages/viewpage.action?pageId=243631521)
  - ○ `java.nio.file.FileAlreadyExistsException: R:\TOTVS\FLUIG\PRODUCAO\jboss\apps\zipfstmp787877799232000323.tmp -> R:\TOTVS\FLUIG\PRODUCAO\jboss\apps\social-ecm-totlets-widgets-communities-all.war`
- [ARQ - Por que ocorre o erro "Unsupported version" ao configurar uma nova versão do MS SQL Server?](https://tdn.totvs.com/pages/viewpage.action?pageId=267782633)
  - ○ `java.lang.RuntimeException: Unsupported version.`
- [ARQ - Por que retorna erro do Apache ao consultar um webservice?](https://tdn.totvs.com/pages/viewpage.action?pageId=269062138)
  - ○ `Interceptor for {http://fco.ws.coi.empresa.com.br/}consultaTabelasGerais#{http://fco.ws.coi.empresa.com.br/}consultarTabelaDeVerbas has thrown exception, unwinding now: org.apache.cxf.interceptor.Fault: Could not send Me`
- [ARQ - Problemas com caracteres especiais na publicação em ambiente Linux](https://tdn.totvs.com/pages/viewpage.action?pageId=419529562)
  - ○ `StreamControlWCM failed: java.lang.RuntimeException: javax.ejb.EJBException: java.nio.file.InvalidPathException: Malformed input or input contains unmappable characters: <caminho do arquivo>`

## BPM

- [BPM 049 - Por que a notificação de exportação da consulta de solicitações não está sendo enviada?](https://tdn.totvs.com/pages/viewpage.action?pageId=243649881)
  - ○ `JBAS014134: EJB Invocation failed on component wdk/ProcessSearcher for method public abstract void com.datasul.technology.webdesk.search.controller.ProcessSearcherBI.exportProcessSearcher(com.datasul.technology.webdesk.s`
  - ○ `java.lang.NoClassDefFoundError: Could not initialize class sun.awt.X11GraphicsEnvironment`
  - ○ `com.datasul.technology.webdesk.exception.ECMException: javax.ejb.EJBException: JBAS014580: Unexpected Error`
- [BPM 051 - Como solucionar o erro que ocorre ao assumir uma tarefa com usuários comuns?](https://tdn.totvs.com/pages/viewpage.action?pageId=243652800)
  - ✅ `dataset-no-permission` `Usuário sem permissão para consultar esse dataset.`
- [BPM 061 - Como solucionar problema ao anexar documento à uma solicitação?](https://tdn.totvs.com/pages/viewpage.action?pageId=240301110)
  - ○ `Erro ao salvar os anexos: Erro ao anexar documento à solicitação: JBAS011469: Transação é requerida para executar essa operação (tanto use a transação ou o contexto de persistência estendido). A mensagem também pode apar`
- [BPM 090 - Como solucionar o erro na movimentação de atividades de serviço?](https://tdn.totvs.com/pages/viewpage.action?pageId=271655314)
  - ○ `WorkflowServiceAsyncQueue -- service jboss.naming.context.java.WorkflowServiceAsyncQueue: javax.naming.NameNotFoundException: WorkflowServiceAsyncQueue -- service jboss.naming.context.java.WorkflowServiceAsyncQueue`
- [BPM 102 - Problemas com o envio de notificação em processos, como resolver?](https://tdn.totvs.com/pages/viewpage.action?pageId=221555408)
  - ○ `EJB ASYNC - 230) ECMNotificationQueue -- service`

## DES

- [DES - Adicionando webservice RPC/encoded](https://tdn.totvs.com/pages/viewpage.action?pageId=265783369)
  - ○ `WSDLToJava Error: Rpc/encoded wsdls are not supported with CXF`
- [DES - Como solucionar o erro ao tentar abrir uma conexão com o banco de dados Progress?](https://tdn.totvs.com/pages/viewpage.action?pageId=272156616)
  - ○ `>>>>>>>>>>>>>>>>>>>>>>>>PASSO 01`
  - ○ `ic: javax.naming.InitialContext@5c50f59a`
  - ○ `dsMGCAD: org.jboss.jca.adapters.jdbc.WrapperDataSource@1fbb6069`
  - ○ `dsMGMOV: org.jboss.jca.adapters.jdbc.WrapperDataSource@4d4bffdc`
  - ○ `>>>>>>>>>>>>>>>>>>>>>>>>>>> PASSO 04`
  - ○ `ARJUNA012140: Adding multiple last resources is disallowed. Trying to add LastResourceRecord(XAOnePhaseResource(LocalXAResourceImpl@1b1eca40[connectionListener=9b2f932 connectionManager=c6df2a4 warned=false currentXid=< `
- [DES - Erro ao tentar conectar no webservice durante a exportação de um formulário](https://tdn.totvs.com/pages/viewpage.action?pageId=241701520)
  - ○ `Erro ao tentar conectar ao servidor. O servidor está inacessível ao cliente ou a conexão foi recusada`
- [DES - Por que a mensagem de erro "Parâmetros informados para conexão são inválidos"?](https://tdn.totvs.com/pages/viewpage.action?pageId=224113492)
  - ○ `Parâmetros informados para conexão são inválidos`
  - ○ `O servidor foi criado, mas ocorreu um erro ao tentar buscar informações. Após solucionado o problema, edite e grave novamente o servidor. Erro: Parâmetros informados para conexão são inválidos`
- [DES - Por que ocorre erro ao exportar ou movimentar formulário 'row size too large'?](https://tdn.totvs.com/pages/viewpage.action?pageId=270924988)
  - ○ `Row size too large (> 8126). Changing some columns to TEXT or BLOB or using ROW_FORMAT=DYNAMIC or ROW_FORMAT=COMPRESSED may help. In current row format, BLOB prefix of 768 bytes is stored inline.`

## Documentação (TDN)

- [Atualização 1.6.1](https://tdn.totvs.com/pages/viewpage.action?pageId=271679254)
  - ○ `será ocultado e também o filtro será removido da sessão do usuário sempre que algum erro for gerado na busca. - Ajuste realizado para que seja possível visualizar os detalhes da solicitação quando o processo possui barra`
- [Atualização 1.6.2](https://tdn.totvs.com/pages/viewpage.action?pageId=274834524)
  - ○ `estava sendo utilizada, era informado um erro, solicitando que seja selecionado usuário. A solução é carregar novamente o campo`
- [Atualização Antecipada 1.6.2](https://tdn.totvs.com/pages/viewpage.action?pageId=301183486)
  - ○ `Erro no carregamento de dependências`
  - ○ `Link de processo não encontrado`
- [Atualização Antecipada 1.6.3](https://tdn.totvs.com/pages/viewpage.action?pageId=322146980)
  - ○ `Não foi possível carregar o menu`
- [Atualização Snowflake (1.6.3)](https://tdn.totvs.com/pages/viewpage.action?pageId=286516079)
  - ○ `Erro no carregamento de dependências`
- [Atualização Waterdrop (1.6.4)](https://tdn.totvs.com/pages/viewpage.action?pageId=317319910)
  - ○ `Não foi possível carregar o menu`
- [Atualizações (1.7.0)](https://tdn.totvs.com/pages/viewpage.action?pageId=552100168)
  - ○ `Invalid byte 2 of 3-byte UTF-8 sequence`
  - ○ `Unable to acquire lock after 15 seconds for key`
  - ✅ `invalid-security-token` `Invalid security token provided`
- [Atualizações (1.8.0)](https://tdn.totvs.com/pages/viewpage.action?pageId=695600349)
  - ○ `com.atlassian.renderer.v2.macro.MacroException: Cannot find attachment 'instalação flow compras.mp4' Aba: Abertura de solicitação de compra Erro ao processar a macro`
  - ○ `com.atlassian.renderer.v2.macro.MacroException: Cannot find attachment 'Instalar e configurar flow Abertura de chamado.mp4' Aba: Abrindo solicitação Erro ao processar a macro`
- [Atualizações (2.0)](https://tdn.totvs.com/pages/viewpage.action?pageId=979805603)
  - ○ `Arquivo Principal não encontrado`
- [Configuração do Fluig Viewer](https://tdn.totvs.com/pages/viewpage.action?pageId=235327464)
  - ○ `Connection failed and the session will be stopped: Connection timed out (Connection timed out): java.net.ConnectException: Connection timed out (Connection timed out)`
  - ○ `Connection failed and the session will be stopped: Connection refused: connect: java.net.ConnectException: Connection refused: connect`
  - ○ `Erro ao gerar a visualização do arquivo. Caso possua permissão, utilize a opção de download do documento`
- [Conversão TOTVS ECM para plataforma TOTVS Fluig](https://tdn.totvs.com/pages/viewpage.action?pageId=257622952)
  - ○ `java.lang.ClassNotFoundException: com.progress.open4gl.ProDataGraphHolder`
  - ○ `JavaException: java.lang.ClassNotFoundException: com.progress.open4gl.ProDataGraphHolder`
- [Correção de erros de Collation em bases MS SQL Server](https://tdn.totvs.com/pages/viewpage.action?pageId=664178959)
  - ○ `com.microsoft.sqlserver.jdbc.SQLServerException: Cannot resolve the collation conflict between \"Latin1_General_CI_AS\" and \"Latin1_General_CI_AI\" in the equal to operation."}}`
  - ○ `com.microsoft.sqlserver.jdbc.SQLServerException: Cannot resolve the collation conflict between \`
- [Descoberta de serviços](https://tdn.totvs.com/pages/viewpage.action?pageId=437265941)
  - ✅ `rest-client-500` `Discovery not available yet for storage. Cause: FLUIG_REST_CLIENT_500. Help: Make sure that the server where fluig is installed has access to the address: http://127.0.1.1:8080. Verifique se o servidor onde está instalad`
- [FL - ARQ - Queda de sessão de usuários e mensagem de erro api.layer:443](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891245770515-FL-ARQ-Queda-de-sess%C3%A3o-de-usu%C3%A1rios-e-mensagem-de-erro-api-layer-443)
  - ○ `Connect to api.layer.com:443 [api.layer.com/104.197.19.184] failed: Connection timed out`
- [Flows \| Aprenda na prática](https://tdn.totvs.com/pages/viewpage.action?pageId=756458404)
  - ○ `com.atlassian.renderer.v2.macro.MacroException: Cannot find attachment 'Abertura de chamado - Abrir solicitação.mp4'`
- [Fluig - ESB - Erro "elemento inesperado" ao consumir WS do TOTVS ESB](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56867193253907-Fluig-ESB-Erro-elemento-inesperado-ao-consumir-WS-do-TOTVS-ESB)
  - ○ `ao consumir WS do TOTVS ESB Tempo aproximado para leitura: 00:00:52 minOcorrênciaEstá ocorrendo o erro de`
- [Fluig - Plataforma - Serviço do Fluig não inicia](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56847339879699-Fluig-Plataforma-Servi%C3%A7o-do-Fluig-n%C3%A3o-inicia)
  - ○ `java.nio.file.ProviderNotFoundException: Provider "jar" not found Essa solução também se aplica em casos onde o log fica sem registrar nenhuma nova linha por um longo período e o serviço não encerra corretamente. 2. Arqu`
  - ○ `(Thread-8 (ActiveMQ-client-global-threads)) *** Could not process the action registerPublicAPIResource. Exception: java.util.zip.ZipException: zip file is empty 3. Falha no deployment de widgets personalizadas Caso o log`
  - ○ `WFLYCTL0013: Operation ("add") failed - address: ([("deployment" => "agenda_instalacoes.war")]) - failure description: "WFLYDC0058: No deployment content with hash b6832b801589053c81a91bf5aed4ca3b0e9780e3 is available...`
  - ○ `WFLYHC0034: Host Controller boot has failed...`
  - ○ `WFLYHC0178: Aborting with exit code 99 4. Verificação do banco de dados Verifique se o banco de dados está disponível e com comunicação ativa com o servidor do Fluig. SQL Server:Consulte o artigo: Fluig - Plataforma - CO`
  - ○ `ERROR [stderr] (Thread-91) java.nio.file.ProviderNotFoundException: Provider "jar" not found Essa`
- [Fluig - Plataforma- CON - Erro 52e no login com protocolo LDAP](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891348513555-Fluig-Plataforma-CON-Erro-52e-no-login-com-protocolo-LDAP)
  - ✅ `ldap-invalid-credentials` `javax.naming.AuthenticationException: [LDAP: error code 49 - 80090308: LdapErr: DSID-0C090434, comment: AcceptSecurityContext error, data 52e, v4f7c`
  - ✅ `ldap-invalid-credentials` `Password Incorrect/Password Required: javax.security.auth.login.FailedLoginException: Password Incorrect/Password Required at com.totvs.foundation.auth//com.totvs.foundation.auth.AbstractFoundationLdap.login(AbstractFoun`
  - ✅ `ldap-invalid-credentials` `javax.security.auth.login.FailedLoginException: Password Incorrect/Password Required at com.totvs.foundation.auth//com.totvs.foundation.auth.AbstractFoundationLdap.login(AbstractFoundationLdap.java:613) AmbienteTOTVS Flu`
- [Fluig - Plataforma- CON - Erro ao criar empresa](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891348431763-Fluig-Plataforma-CON-Erro-ao-criar-empresa)
  - ✅ `db-connection-lost` `(Thread-30 (ActiveMQ-client-global-threads)) com.totvs.technology.foundation.common.exception.FDNCreateException: Erro as buscar datasource: java.net.ConnectException: WFLYPRT0023: Could not connect to remote+http://[IP_`
  - ○ `com.totvs.technology.foundation.common.exception.FDNCreateException: Erro as buscar datasource: java.net.ConnectException: WFLYPRT0023: Could not connect to remote+http://[IP_DO_SERVIDOR]:9990. The connection timed out A`
- [Fluig – Plataforma – FDN – Erro ORA-1205 quando inicia o TOTVS Fluig](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891556406675-Fluig-Plataforma-FDN-Erro-ORA-1205-quando-inicia-o-TOTVS-Fluig)
  - ✅ `db-connection-lost` `IJ000604: Throwable while attempting to get a new connection: null: javax.resource.ResourceException: IJ031084: Unable to create connection Caused by: java.sql.SQLException: Listener refused the connection with the follo`
  - ○ `java.sql.SQLException: Listener refused the connection with the following error: ORA-12505, TNS:listener does not currently know of SID given in connect descriptorAmbienteTOTVS Fluig - Instalação - A partir da versão 1.6`
- [Identity \| Mensagem "Credenciais de acesso inválidas" ao realizar login](https://tdn.totvs.com/pages/viewpage.action?pageId=817648697)
  - ○ `Credenciais de acesso inválidas`
- [Identity \| Mensagem "Error converting XML. Attempt to write a read-only database attempt to write a readonly database." ao executar o Smartsync](https://tdn.totvs.com/pages/viewpage.action?pageId=391552192)
  - ○ `Error converting XML. Attempt to write a read-only database attempt to write a readonly database.`
- [Identity \| Perguntas frequentes](https://tdn.totvs.com/display/fluig/Identity+%7C+Perguntas+frequentes)
  - ○ `Credenciais de acesso inválidas`
- [Impressão de cópia controlada](https://tdn.totvs.com/pages/viewpage.action?pageId=152802071)
  - ○ `java.lang.NoClassDefFoundError : null`
  - ○ `java.lang.NoClassDefFoundError : null” ao imprimir documentos Microsoft® Office. Para mais detalhes de`
- [Inconsistências de desenvolvimento](https://tdn.totvs.com/pages/viewpage.action?pageId=461913484)
  - ○ `Parâmetros informados para conexão são inválidos`
- [LOG - Dicionário de Logs](https://tdn.totvs.com/pages/viewpage.action?pageId=715832745)
  - ✅ `assignment-no-common-users` `[Solicitação: 5765] - Erro ao salvar tarefa: Não existem colaboradores em comum para os mecanismos de atribuição da tarefa e da condição. - Usuário Executor: XXX \| O usuário a quem foi atribuída a tarefa, não está config`
  - ✅ `custom-event-error` `[Solicitação: 1254613] - Processo: XXX - versão: XXX - Usuário Executor : XXX - Gestor : Não - Substituto : Não - Estado atual : 4 - Executando evento : afterStateEntry ERRO AO EXECUTAR SCRIPT -> NOK - Wrapped java.lang.`
  - ✅ `impersonation-denied` `Acesso negado: Usuário xxxxxx sem permissão de personificação: com.totvs.technology.foundation.common.exception.FDNAccessDeniedException: Acesso negado: Usuário xxxxxx sem permissão de personificação \| A personificação é`
  - ✅ `integration-service-timeout` `Connect to 177.135.135.218:8082 [/177.135.135.218] failed: Connection timed out (Connection timed out): org.apache.http.conn.HttpHostConnectException: Connect to 177.135.135.218:8082 [/177.135.135.218] failed: Connection`
  - ✅ `war-access-denied` `Ocorreu um erro ao fazer a copia do arquivo do arquivo: Destination 'C:\fluig\appserver\apps\contratos_rm.war' exists but is read-only: java.io.IOExceptionouERROR [stderr] (Thread-87) java.nio.file.AccessDeniedException:`
  - ✅ `widget-duplicated` `Ocorreu um erro ao fazer o upload do arquivo: wcmapplicationcenter.duplicatedresource: com.fluig.wcm.core.exception.DuplicatedResourceException: wcmapplicationcenter.duplicatedresource \| Ele entende que a widget está dup`
- [Métodos de contorno de lentidão na plataforma](https://tdn.totvs.com/pages/viewpage.action?pageId=817650828)
  - ○ `CustomizationManagerImpl.invokeFunction.createDataset executou por 32 segundos`
  - ○ `params: [[[Ljava.lang.String;@6c45e716, [Lcom.totvs.technology.foundation.dataset.SearchConstraint;@a1b6a73, null], Thread = default task-39, datasetId = ds_RMConsulta]`
  - ○ `DatasetFactory.getDataset.ds_RMConsulta executou por 32 segundos`
  - ○ `params: [[TBC012.05, 1, T], [FIELD_NAME=COLIGADA; INITIAL_VALUE=1; FINAL_VALUE=1; CONSTRAINT_TYPE=MUST; IS_LIKE_SEARCH=false; ], null]`
  - ○ `No method was found for the WSDL operation {http://www.totvs.com/}RealizarConsultaSQLContexto.`
  - ○ `CustomizationManagerImpl.invokeFunction.createDataset ja esta sendo executado por 2211 segundos params: [[[Ljava.lang.String;@268d1e17, null, null], Thread = default task-6727, datasetId = dsDatabase]`
- [Plataforma \| Perguntas frequentes](https://tdn.totvs.com/display/fluig/Plataforma+%7C+Perguntas+frequentes)
  - ○ `Parâmetros informados para conexão são inválidos`
- [Plataforma ❙ Importar processo com imagem no Fluig utilizando APIs](https://tdn.totvs.com/pages/viewpage.action?pageId=699193954)
  - ○ `Não foi possível exibir o fluxo do processo`
- [Release 12.2.0](https://tdn.totvs.com/display/fluig/Release+12.2.0)
  - ○ `no componte Identifier, é acusado o seguinte erro:`
  - ○ `The property XPath of the component Identifier0 is invalid. Special characters". Tal XPath não é invalido e não contém caracteres especiais.`
- [Release 12.2.1](https://tdn.totvs.com/display/fluig/Release+12.2.1)
  - ○ `Column 'TRANSACTIONID' cannot be null. Em conseqüência ocorria o problema conhecido CamelBinding entrando em loop.`
  - ○ `Failed to start route route_MailReceiver-aux because of Multiple consumers for the same endpoint is not allowed.`
- [Release 12.2.2](https://tdn.totvs.com/display/fluig/Release+12.2.2)
  - ○ `UnsupportedEncodingException". Mesmo informando um componente OnError no diagrama para tratar a mensagem não consegue capturar a exceção e o fluig ESB para de receber emails.`
- [Release 12.3.1](https://tdn.totvs.com/display/fluig/Release+12.3.1)
  - ○ `java.lang.IllegalStateException: no source files`
  - ○ `no source files java.lang.IllegalStateException: no source files`
- [RH - TOTVS RH Admissão Digital - AD - Erro - Consulta Pessoa - Erro na busca do token de conexão com o RM - 400](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56893136577171-RH-TOTVS-RH-Admiss%C3%A3o-Digital-AD-Erro-Consulta-Pessoa-Erro-na-busca-do-token-de-conex%C3%A3o-com-o-RM-400)
  - ○ `Erro - Consulta Pessoa - Erro na busca do token de conexão com o RM - 400`
- [RH - TOTVS RH Admissão Digital - AD - Erro Não foi possível resolver as condições da atividade automática](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56863249450899-RH-TOTVS-RH-Admiss%C3%A3o-Digital-AD-Erro-N%C3%A3o-foi-poss%C3%ADvel-resolver-as-condi%C3%A7%C3%B5es-da-atividade-autom%C3%A1tica)
  - ○ `Erro Não foi possível resolver as condições da atividade automática`
- [RH - TOTVS RH Admissão Digital - AD - Na etapa Validar dados da Folha de Pagamento o que avaliar quando apresenta o Erro integração Criação Funcionário Não é possível inserir um valor para a CHAPA quando o parâmetro de gerar chapa incremental está ativado](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56893128737555-RH-TOTVS-RH-Admiss%C3%A3o-Digital-AD-Na-etapa-Validar-dados-da-Folha-de-Pagamento-o-que-avaliar-quando-apresenta-o-Erro-integra%C3%A7%C3%A3o-Cria%C3%A7%C3%A3o-Funcion%C3%A1rio-N%C3%A3o-%C3%A9-poss%C3%ADvel-inserir-um-valor-para-a-CHAPA-quando-o-par%C3%A2metro-de-gerar-chapa-incremental-est%C3%A1-ativado)
  - ○ `Erro integração Criação Funcionário Não é possível inserir um valor para a CHAPA quando o parâmetro de gerar chapa incremental está ativado. Desative o parâmetro no parametrizador ou informe o campo CHAPA em branco.`
- [RH - TOTVS RH Admissão Digital - AD - O que avaliar quando apresentar o erro: Atenção consistência da empresa e filial não foi ativada](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56862660093971-RH-TOTVS-RH-Admiss%C3%A3o-Digital-AD-O-que-avaliar-quando-apresentar-o-erro-Aten%C3%A7%C3%A3o-consist%C3%AAncia-da-empresa-e-filial-n%C3%A3o-foi-ativada)
  - ○ `e dessa forma, interfere nos demais dataset da admissão. O erro também pode acontecer quando os seguintes datasets abaixo não estão sincronizados no ambiente.`
- [Servidor de licenças](https://tdn.totvs.com/pages/viewpage.action?pageId=461899685)
  - ○ `Houve uma falha na validação da licença`

## ECM

- [ECM - Mensagem "O sistema não pode encontrar o caminho especificado" ao tentar visualizar documento](https://tdn.totvs.com/pages/viewpage.action?pageId=266982513)
  - ○ `Failed to read GlobalParam: : java.lang.StringIndexOutOfBoundsException: String index out of range: -1`
  - ○ `null\999\1000\Documento.pdf (O sistema não pode encontrar o caminho especificado): java.io.FileNotFoundException: null\999\1000\Documento.pdf (O sistema não pode encontrar o caminho especificado)`

## IDE

- [IDE - Mensagem "Ocorreu um erro ao tentar conectar ao servidor do Identity." Como corrigir?](https://tdn.totvs.com/pages/viewpage.action?pageId=224132873)
  - ○ `### IDM TEST ### : ERROR: java.net.ConnectException: Connection timed out: connect: com.sun.jersey.api.client.ClientHandlerException: java.net.ConnectException: Connection timed out: connect`
  - ○ `Ocorreu um erro ao tentar conectar ao servidor do Identity.`
  - ○ `Ocorreu um erro ao tentar conectar ao servidor do Identity. Verifique se as informações estão corretas`

## Identity · ACE

- [Fluig - Identity - ACE - Erro ao acessar o Identity a partir do smartphone](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56867201089043-Fluig-Identity-ACE-Erro-ao-acessar-o-Identity-a-partir-do-smartphone)
  - ○ `Server Error401 - Unauthorized: Access is denied due to invalid credentials.You do not have permission to view this directory or page using the credentials that you supplied.`

## Plataforma · ANA

- [Fluig - Plataforma - ANA - Mensagem "Failed to upload data" ao tentar enviar informações para o Analytics](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891234710291-Fluig-Plataforma-ANA-Mensagem-Failed-to-upload-data-ao-tentar-enviar-informa%C3%A7%C3%B5es-para-o-Analytics)
  - ○ `Failed to upload data dataset.solicitacao: com.totvs.technology.analytics.exception.AnalyticsException: Missing Good Data pass for tenant: 1 Ela indica que a senha do projeto pode estar incorreta ou não está configurada `
- [Fluig - Plataforma - ANA - Problema na construção do SQL para exportar dados históricos do Analytics](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891219717267-Fluig-Plataforma-ANA-Problema-na-constru%C3%A7%C3%A3o-do-SQL-para-exportar-dados-hist%C3%B3ricos-do-Analytics)
  - ○ `Ocorreu um erro na geração do CSV: ORA-00904:`
  - ○ `Ocorreu um erro na geração do CSV: ORA-00904: "CAMPO_DO_FORMULARIO": invalid identifier`
- [Fluig - Plataforma - ANA - Server returned code 401](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891201833747-Fluig-Plataforma-ANA-Server-returned-code-401)
  - ○ `Failed to upload data dataset.solicitacao: java.lang.Exception: Server returned code 401 AmbienteTOTVS Fluig Plataforma - Analytics - Todas as versões Causa Esse erro é retornado quando a autenticação foi inválida, ou se`
  - ○ `ERROR [com.totvs.technology.analytics.service.GoodDataConsumer] (EJB TIMER - 5) Failed to upload data dataset.solicitacao: java.lang.Exception: Server returned code 401 AmbienteTOTVS Fluig Plataforma - Analytics - Todas `
- [Fluig - Plataforma - ANA - Server returned code 403](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891219432595-Fluig-Plataforma-ANA-Server-returned-code-403)
  - ○ `Failed to upload data dataset.place: java.lang.Exception: Server returned code 403 AmbienteTOTVS Fluig Plataforma - Analytics - Todas as versões. Causa O erro ocorre caso o servidor não tenha acesso ao ambiente Analytics`
  - ○ `ERROR [com.totvs.technology.analytics.service.GoodDataConsumer] (EJB TIMER - 4) Failed to upload data dataset.place: java.lang.Exception: Server returned code 403 AmbienteTOTVS Fluig Plataforma - Analytics - Todas as ver`

## Plataforma · ARQ

- [Fluig - Plataforma - ARQ - Como resolver os erros: Update 10007 Failed/ERROR EXECUTING UPDATES](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891239427219-Fluig-Plataforma-ARQ-Como-resolver-os-erros-Update-10007-Failed-ERROR-EXECUTING-UPDATES)
  - ✅ `update-failed` `ERROR EXECUTING UPDATES. EXECUTION FAIL.`
  - ✅ `update-failed` `java.nio.file.NoSuchFileException: D:\totvs\fluig\icons\ECM\ecm_diagnosticcenter.png -> G:\GED\pageIcon\diagnosticscenter.ecm_diagnosticcenter.png Como solucionar essa situação? AmbienteTOTVS Fluig Plataforma - Configura`
- [Fluig - Plataforma - ARQ - Erro ao acessar recursos no menu Soluções](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891321537811-Fluig-Plataforma-ARQ-Erro-ao-acessar-recursos-no-menu-Solu%C3%A7%C3%B5es)
  - ✅ `rest-client-401` `java.sql.SQLSyntaxErrorException: ORA-00933: comando SQL não encerrado adequadamente Caused by: org.hibernate.exception.SQLGrammarException: could not extract ResultSet Por que esse erro está ocorrendo? Como resolver?Amb`
  - ○ `java.sql.SQLSyntaxErrorException: ORA-00933: comando SQL não encerrado adequadamente Caused by: org.hibernate.exception.SQLGrammarException: could not extract ResultSet`
  - ○ `Caused by: java.sql.SQLSyntaxErrorException: ORA-00933: comando SQL não encerrado adequadamente Caused by: org.hibernate.exception.SQLGrammarException: could not extract ResultSet`
- [Fluig - Plataforma - ARQ - Serviço do Fluig entra em loop e não abre a página de login](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891257941139-Fluig-Plataforma-ARQ-Servi%C3%A7o-do-Fluig-entra-em-loop-e-n%C3%A3o-abre-a-p%C3%A1gina-de-login)
  - ○ `java.nio.file.ProviderNotFoundException: Provider "jar" not found`
  - ○ `at java.base/java.nio.file.FileSystems.newFileSystem(FileSystems.java:357)`
  - ○ `at com.totvs.technology.wcm//com.totvs.technology.wcm.WCMService$StandAloneScanner.createWarZip(WCMService.java:1272)`
  - ○ `at com.totvs.technology.wcm//com.totvs.technology.wcm.WCMService$StandAloneScanner.run(WCMService.java:1134)`
  - ✅ `db-async-duplicate-benign` `at java.base/java.lang.Thread.run(Thread.java:834) AmbienteTOTVS Fluig Plataforma - Configurações Técnicas - Todas as versões Solução01. Identificar os erros mencionados acima no seu arquivo server.log, disponível no cam`

## Plataforma · BPM

- [Fluig - Plataforma - BPM - Autenticação em WS com identity](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56867176234899-Fluig-Plataforma-BPM-Autentica%C3%A7%C3%A3o-em-WS-com-identity)
  - ✅ `identity-ws-auth-401` `Error authenticateUserAuthToken: {"errorCode":401,"errorMessage":"Not authorized. TaskID: 2335391f-4a2b-44b0-b8b5-ef285e12135f","possibleResponsibleField":"Not authorized"} Neste caso, é necessário verificar a senha e ca`
- [Fluig - Plataforma - BPM - Erro ao exportar formulário: WFLYJPA0060: Transaction is required to perform this operation (either use a transaction or extended persistence context)](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891551642643-Fluig-Plataforma-BPM-Erro-ao-exportar-formul%C3%A1rio-WFLYJPA0060-Transaction-is-required-to-perform-this-operation-either-use-a-transaction-or-extended-persistence-context)
  - ✅ `db-constraint-violation` `com.microsoft.sqlserver.jdbc.SQLServerException: Violation of PRIMARY KEY constraint 'PK__TABELA__XXXXXXX'. Cannot insert duplicate key in object 'dbo.TABELA_EXEMPLO'. The duplicate key value is (ID, COLUNA1, COLUNA2, CO`
- [Fluig - Plataforma - BPM - Exportação de consulta de solicitação não gera relatório](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56892244660627-Fluig-Plataforma-BPM-Exporta%C3%A7%C3%A3o-de-consulta-de-solicita%C3%A7%C3%A3o-n%C3%A3o-gera-relat%C3%B3rio)
  - ○ `java.lang.NullPointerException`
- [Fluig - Plataforma - BPM - Formulário em branco](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891248423955-Fluig-Plataforma-BPM-Formul%C3%A1rio-em-branco)
  - ✅ `form-file-not-found` `Não foi possível renderizar a ficha '/mnt/fluig/forms/3/1000/formulario.html'.: java.nio.file.NoSuchFileException: /mnt/fluig/forms/3/1000/formulario.html/formulario.html AmbienteTOTVS Fluig Plataforma - Processos - Toda`
- [Fluig - Plataforma - BPM - Mensagem "Row size too large" ao exportar ou movimentar formulário](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56857067082771-Fluig-Plataforma-BPM-Mensagem-Row-size-too-large-ao-exportar-ou-movimentar-formul%C3%A1rio)
  - ○ `Row size too large (> 8126). Changing some columns to TEXT or BLOB or using ROW_FORMAT=DYNAMIC or ROW_FORMAT=COMPRESSED may help. In current row format, BLOB prefix of 768 bytes is stored inline.Por que isso ocorre?Ambie`
- [Fluig - Plataforma - BPM - Quantidade de caracteres inserida excede a limitação permitida pelo banco de dados](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56867200644499-Fluig-Plataforma-BPM-Quantidade-de-caracteres-inserida-excede-a-limita%C3%A7%C3%A3o-permitida-pelo-banco-de-dados)
  - ○ `Não foi possível salvar as alterações, a quantidade de caracteres inserida excede a limitação permitida pelo banco de dados. AmbienteTOTVS Fluig Plataforma - Processos - Banco de Dados Oracle.`

## Plataforma · CON

- [Fluig - Plataforma - CON - Alguns e-mails não são enviados para os usuários](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891202021907-Fluig-Plataforma-CON-Alguns-e-mails-n%C3%A3o-s%C3%A3o-enviados-para-os-usu%C3%A1rios)
  - ✅ `mail-send-failed` `(Thread-17998 (ActiveMQ-client-global-threads)) Erro 432 ao enviar email: : com.sun.mail.smtp.SMTPSendFailedException: 432 4.3.2 Concurrent connections limit exceeded. Visit https://aka.ms/concurrent_sending for more inf`
- [Fluig - Plataforma - CON - Atualização do Java para a OpenJDK 11 na release 1.7.0](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56890547115411-Fluig-Plataforma-CON-Atualiza%C3%A7%C3%A3o-do-Java-para-a-OpenJDK-11-na-release-1-7-0)
  - ○ `Could not create the Java Virtual Machine.[Server:fluig1] Error: A fatal exception has occurred. Program will exit Como corrigir o problema`
- [Fluig - Plataforma - CON - Como solucionar o erro: "Caused by: java.lang.OutOfMemoryError: Java heap space"](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891245251219-Fluig-Plataforma-CON-Como-solucionar-o-erro-Caused-by-java-lang-OutOfMemoryError-Java-heap-space)
  - ✅ `out-of-memory` `(Thread-2702 (ActiveMQ-client-global-threads)) WFLYEJB0034: EJB Invocation failed on component TotvsTechMessageBean for method public void com.totvs.technology.social.jms.service.TotvsTechMessageBean.onMessage(javax.jms.`
  - ✅ `out-of-memory` `java.lang.OutOfMemoryError: Java heap space"`
  - ✅ `out-of-memory` `java.lang.OutOfMemoryError: Java heap space AmbienteTOTVS Fluig Plataforma - Configurações Técnicas - Todas as versões Causa Não realizar o ajuste na configuração padrão do uso de memória ou execução de tarefas travadas `
  - ✅ `out-of-memory` `java.lang.OutOfMemoryError: Java heap space`
  - ✅ `out-of-memory` `javax.ejb.EJBException: WFLYEJB0442: Unexpected ErrorCaused by: java.lang.OutOfMemoryError: Java heap space AmbienteTOTVS Fluig Plataforma - Configurações Técnicas - Todas as versões`
  - ✅ `out-of-memory` `Caused by: java.lang.OutOfMemoryError: Java heap space`
- [Fluig - Plataforma - CON - Conflitos de porta ao iniciar o serviço](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891352867347-Fluig-Plataforma-CON-Conflitos-de-porta-ao-iniciar-o-servi%C3%A7o)
  - ✅ `port-in-use` `MSC000001: Failed to start service jboss.jacorb.poa-service.rootpoa: org.jboss.msc.service.StartException in service jboss.jacorb.poa-service.rootpoa: org.omg.CORBA.INITIALIZE: Could not create server socket (3525): java`
  - ✅ `port-in-use` `java.net.BindException: Address already in use: JVM_Bind`
- [Fluig - Plataforma - CON - Erro ao informar o servidor no Android](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891337032979-Fluig-Plataforma-CON-Erro-ao-informar-o-servidor-no-Android)
  - ○ `java.security.cert.CertPathValidatorException: Trust anchor for certification path not found.`
  - ○ `Algo deu errado: java.security.cert.CertPathValidatorException: Trust anchor for certification path not found.`
- [Fluig - Plataforma - CON - Erro ao verificar disponibilidade de atualização](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56867178620307-Fluig-Plataforma-CON-Erro-ao-verificar-disponibilidade-de-atualiza%C3%A7%C3%A3o)
  - ○ `Ops! Ocorreu um erro ao verificar a disponibilidade de atualizações do`
- [Fluig - Plataforma - CON - Erro de conexão com o banco SQL Server ao iniciar a plataforma](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56890619294867-Fluig-Plataforma-CON-Erro-de-conex%C3%A3o-com-o-banco-SQL-Server-ao-iniciar-a-plataforma)
  - ✅ `db-connection-lost` `com.microsoft.sqlserver.jdbc.SQLServerException: The TCP/IP connection to the host localhost, port 1433 has failed. Error: "Connection refused: connect. Verify the connection properties. Make sure that an instance of SQL`
  - ○ `com.microsoft.sqlserver.jdbc.SQLServerException: The TCP/IP connection to the host localhost, port 1433 has failed. Error:`
  - ○ `com.microsoft.sqlserver.jdbc.SQLServerException: Login failed for user 'fluig'. Reason: The password of the account must be changed.`
  - ○ `Connection refused: connect. Verify the connection properties. Make sure that an instance of SQL Server is running on the host and accepting TCP/IP connections at the port. Make sure that TCP connections to the port are `
- [Fluig - Plataforma - CON - Erro de deploy na inicialização da plataforma](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891355475731-Fluig-Plataforma-CON-Erro-de-deploy-na-inicializa%C3%A7%C3%A3o-da-plataforma)
  - ○ `JBAS013412: O intervalo após [3600] segundos de espera para estabilidade do contêiner de serviço. A operação será revertida. A etapa que primeiro atualizou o contêiner do serviço era 'deploy' no endereço '[("deployment" `
  - ○ `JBAS015870: O procedimento da implantação "fluig-server.ear" foi revertido com falha de mensagem "JBAS013487: A operação entrou em intervalo esperando pela estabilidade do contêiner de serviço"`
  - ○ `foi revertido com falha de mensagem`
- [Fluig - Plataforma - CON - Erro de senha incorreta ao configurar certificado HTTPS (Algorithm HmacPBESHA256 not available)](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891305426707-Fluig-Plataforma-CON-Erro-de-senha-incorreta-ao-configurar-certificado-HTTPS-Algorithm-HmacPBESHA256-not-available)
  - ○ `Integrity check failed: java.security.NoSuchAlgorithmException: Algorithm HmacPBESHA256 not available: java.security.KeyStoreException: Integrity check failed: java.security.NoSuchAlgorithmException: Algorithm HmacPBESHA`
- [Fluig - Plataforma - CON - Erro de senha incorreta ao configurar certificado HTTPS (failed to decrypt safe contents entry)](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891194056979-Fluig-Plataforma-CON-Erro-de-senha-incorreta-ao-configurar-certificado-HTTPS-failed-to-decrypt-safe-contents-entry)
  - ○ `java.io.IOException: keystore password was incorrectCaused by: java.security.UnrecoverableKeyException: failed to decrypt safe contents entry: javax.crypto.BadPaddingException: Given final block not properly padded. Such`
  - ○ `java.io.IOException: keystore password was incorrectCaused by: java.security.UnrecoverableKeyException: failed to decrypt safe contents entry: javax.crypto.BadPaddingException: Given final block not properly padded. Such`
- [Fluig - Plataforma - CON - Erro no log ao tentar abrir uma conexão com o banco de dados Progress](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891310208531-Fluig-Plataforma-CON-Erro-no-log-ao-tentar-abrir-uma-conex%C3%A3o-com-o-banco-de-dados-Progress)
  - ○ `>>>>>>>>>>>>>>>>>>>>>>>>PASSO 01`
  - ○ `ic: javax.naming.InitialContext@5c50f59a`
  - ○ `dsMGCAD: org.jboss.jca.adapters.jdbc.WrapperDataSource@1fbb6069`
  - ○ `dsMGMOV: org.jboss.jca.adapters.jdbc.WrapperDataSource@4d4bffdc`
  - ○ `>>>>>>>>>>>>>>>>>>>>>>>>>>> PASSO 04`
  - ○ `ARJUNA012140: Adding multiple last resources is disallowed. Trying to add LastResourceRecord(XAOnePhaseResource(LocalXAResourceImpl@1b1eca40[connectionListener=9b2f932 connectionManager=c6df2a4 warned=false currentXid=< `
- [Fluig - Plataforma - CON - Erro no Slot 4012 ao acessar Fluig](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56867608244243-Fluig-Plataforma-CON-Erro-no-Slot-4012-ao-acessar-Fluig)
  - ○ `ERROR: Não foi possível verificar o licenciamento do fluig! Acesse o monitor de licenças e verifique se o slot 4012 está disponível.`
  - ○ `Conexão com o servidor de licenças realizadas com sucesso, mas não foi possível verificar a sua licença. Verifique o slot 4012 e tente novamente" ou na tela de login "ERROR: Não foi possível verificar o licenciamento do `
- [Fluig - Plataforma - CON - Falha na inicialização do Fluig com MySQL (Public Key Retrieval is not allowed)](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56889935062675-Fluig-Plataforma-CON-Falha-na-inicializa%C3%A7%C3%A3o-do-Fluig-com-MySQL-Public-Key-Retrieval-is-not-allowed)
  - ○ `java.sql.SQLNonTransientConnectionException: Public Key Retrieval is not allowed", você precisará fazer ajustes na sua configuração com o MySQL. Esse erro ocorre quando você tenta se conectar a um banco de dados MySQL (g`
  - ○ `java.sql.SQLNonTransientConnectionException: Public Key Retrieval is not allowed`
- [Fluig - Plataforma - CON - Mensagem "Address already in use" no log](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56867223598867-Fluig-Plataforma-CON-Mensagem-Address-already-in-use-no-log)
  - ✅ `port-in-use` `MSC000001: Failed to start service jboss.remoting.server.remoting-connector: org.jboss.msc.service.StartException in service jboss.remoting.server.remoting-connector: JBAS017112: Address already in use: bind 192.168.0.1:`
  - ✅ `port-in-use` `java.net.BindException: Address already in use: bind at sun.nio.ch.Net.bind0(Native Method) [rt.jar:1.7.0_76] at sun.nio.ch.Net.bind(Net.java:444) [rt.jar:1.7.0_76] at sun.nio.ch.Net.bind(Net.java:436) [rt.jar:1.7.0_76] `
  - ✅ `port-in-use` `java.net.BindException: Address already in use: bind`
- [Fluig - Plataforma - CON - Mensagem "Cannot resolve the collation conflict" na inicialização](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56867246204691-Fluig-Plataforma-CON-Mensagem-Cannot-resolve-the-collation-conflict-na-inicializa%C3%A7%C3%A3o)
  - ○ `com.microsoft.sqlserver.jdbc.SQLServerException: Cannot resolve the collation conflict between "Latin1_General_CI_AS" and "SQL_Latin1_General_CP1_CI_AS" in the equal to operation. AmbienteTOTVS Fluig Plataforma - Configu`
  - ○ `com.microsoft.sqlserver.jdbc.SQLServerException: Cannot resolve the collation conflict between`
  - ○ `Cannot resolve the collation conflict`
- [Fluig - Plataforma - CON - Mensagem "Conexão websocket falhou" ao testar conexão com o Realtime](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891113596051-Fluig-Plataforma-CON-Mensagem-Conex%C3%A3o-websocket-falhou-ao-testar-conex%C3%A3o-com-o-Realtime)
  - ○ `Conexão interna com o servidor Realtime realizada com sucesso, mas a conexão websocket falhou. Verifique a configuração: URL para recebimento de notificações.`
- [Fluig - Plataforma - CON - Mensagem "Could not open connection"](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56867178212755-Fluig-Plataforma-CON-Mensagem-Could-not-open-connection)
  - ✅ `db-connection-lost` `javax.persistence.PersistenceException: org.hibernate.exception.GenericJDBCException: Could not open connection AmbienteTOTVS Fluig Plataforma - Configurações técnicas - A partir da versão 1.6.0`
  - ✅ `db-connection-lost` `Could not open connection. Como posso resolver esta situação`
- [Fluig - Plataforma - CON - Mensagem "Falha ao criar um registro"](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56867246173715-Fluig-Plataforma-CON-Mensagem-Falha-ao-criar-um-registro)
  - ○ `com.totvs.technology.foundation.common.exception.FDNLSMaxUserException: LS: Quantidade mÃ¡xima de usuÃ¡rios excedida Para baixar o log, acesse Painel de Controle > Segurança e acesso > Controle de log > Baixar log do ser`
- [Fluig - Plataforma - CON - Mensagem "Invalid security token provided" ao tentar efetuar login](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891336999315-Fluig-Plataforma-CON-Mensagem-Invalid-security-token-provided-ao-tentar-efetuar-login)
  - ✅ `invalid-security-token` `Invalid security token provided: javax.security.auth.login.FailedLoginException: Invalid security token providedat com.totvs.foundation.auth//com.totvs.foundation.auth.jwt.JwtBroker.of(JwtBroker.java:34)at com.totvs.foun`
  - ✅ `invalid-security-token` `Invalid security token provided`
- [Fluig - Plataforma - CON - Mensagem "Não foi possível verificar os dados do servidor no login" no My fluig](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891277965331-Fluig-Plataforma-CON-Mensagem-N%C3%A3o-foi-poss%C3%ADvel-verificar-os-dados-do-servidor-no-login-no-My-fluig)
  - ○ `Não foi possível verificar os dados do servidor no login`
  - ○ `Não foi possível verificar os dados do servidor.`
- [Fluig - Plataforma - CON - Mensagem FLUIG_REST_CLIENT_500 no log antes da inicialização da plataforma](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891201322003-Fluig-Plataforma-CON-Mensagem-FLUIG-REST-CLIENT-500-no-log-antes-da-inicializa%C3%A7%C3%A3o-da-plataforma)
  - ✅ `rest-client-500` `Error communicating with web-page API: com.fluig.core.exception.InternalServerErrorException: FLUIG_REST_CLIENT_500 Discovery not available yet for i18n`
  - ✅ `rest-client-500` `Discovery not available yet for i18n. Cause: FLUIG_REST_CLIENT_500. Help: Make sure that the server where fluig is installed has access to the address: http://[endereço fluig]:[porta]. Verifique se o servidor onde está i`
- [Fluig - Plataforma - CON - Mensagem WARN aparecendo constantemente no log da plataforma](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56867213419155-Fluig-Plataforma-CON-Mensagem-WARN-aparecendo-constantemente-no-log-da-plataforma)
  - ○ `HHH000104: firstResult/maxResults specified with collection fetch; applying in memory!Essa mensagem é gerada em vários pontos do sistema, sendo assim não é possível realizar o mapeamento de todos os lugares onde pode oco`
- [Fluig - Plataforma - CON - Modo demonstração ativo](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56867230011411-Fluig-Plataforma-CON-Modo-demonstra%C3%A7%C3%A3o-ativo)
  - ○ `ERROR: Modo demonstração ativo. Envio o arquivo de emergência ou continue no modo demonstração ERROR: Não foi possível verificar o licenciamento da plataforma!`
- [Fluig - Plataforma - CON - Os serviços não inicializam e a página de login não é exibida](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56890535235859-Fluig-Plataforma-CON-Os-servi%C3%A7os-n%C3%A3o-inicializam-e-a-p%C3%A1gina-de-login-n%C3%A3o-%C3%A9-exibida)
  - ✅ `db-connection-lost` `java.sql.SQLException:javax.resource.ResourceException: IJ000453: Unable to get managed connection forjava:/jdbc/FluigDSRO Caused by: com.microsoft.sqlserver.jdbc.SQLServerException: Falha na conexão TCP/IPcom o host loc`
  - ✅ `db-connection-lost` `java.sql.SQLException: javax.resource.ResourceException: IJ000453:Unable to get managed connection for java:/jdbc/FluigDS Caused by: java.sql.SQLException: Listener refused the connection with the following error:ORA-125`
  - ✅ `db-connection-lost` `java.sql.SQLException: javax.resource.ResourceException: IJ000453: Unable to get managed connection forjava:/jdbc/FluigDSRO Caused by: com.microsoft.sqlserver.jdbc.SQLServerException: Falha na conexão TCP/IPcom o host lo`
  - ○ `com.microsoft.sqlserver.jdbc.SQLServerException: Cannot open database`
  - ○ `Connection refused: connect. Verifique aspropriedades da conexão. Verifique se uma instância do SQL Server está sendoexecutada no host e se está aceitando conexões TCP/IP na porta. Verifique se asconexões TCP na porta nã`
- [Fluig - Plataforma - CON - Perda de conexão com o banco de dados](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56867178113683-Fluig-Plataforma-CON-Perda-de-conex%C3%A3o-com-o-banco-de-dados)
  - ○ `Unable to get managed connection for java:/jdbc/FluigDSRO`
- [Fluig - Plataforma - CON - Validações de configuração em banco de dados](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56867177951123-Fluig-Plataforma-CON-Valida%C3%A7%C3%B5es-de-configura%C3%A7%C3%A3o-em-banco-de-dados)
  - ○ `===================================================================`
  - ○ `== Alterar o collation da base`
  - ○ `== Collation correto Latin1_General_CI_AS`
  - ○ `=================================================================== ou então: [Server:fluig1]`
  - ○ `== Alterar o charset da base [Server:fluig1]`
  - ○ `== Charset correto AL32UTF8 Obs: o arquivo de log pode ser acessado em [diretório_instalação]\appserver\domain\servers\fluig1\log\server.log.AmbienteTOTVS Fluig Plataforma - Configurações técnicas - A partir da atualizaç`

## Plataforma · DES

- [Fluig - Plataforma - DES - Adicionando webservice RPC/encoded](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891234032403-Fluig-Plataforma-DES-Adicionando-webservice-RPC-encoded)
  - ○ `WSDLToJava Error: Rpc/encoded wsdls are not supported with CXF AmbienteTOTVS Fluig Plataforma - Desenvolvimento sobre a plataforma - Versão 1.7.0 Lake e superiores.Causa A causa do erro acontece porque o modelo CXF não d`
  - ○ `18:45:10,876 ERROR [com.datasul.technology.webdesk.integration.business.ECMWsdlToJava] (http-pool-threads - 82) WSDLToJava Error: Rpc/encoded wsdls are not supported with CXF AmbienteTOTVS Fluig Plataforma - Desenvolvime`
- [Fluig - Plataforma - DES - Ao cadastrar serviço retorna o erro PKIX path validation failed](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891246849299-Fluig-Plataforma-DES-Ao-cadastrar-servi%C3%A7o-retorna-o-erro-PKIX-path-validation-failed)
  - ○ `java.security.cert.CertPathValidatorException: validity check failed AmbienteTOTVS Fluig Plataforma - Desenvolvimento sobre a Plataforma - Todas as versõesCausaEsse incidente ocorre, pois há algum problema com a configur`
  - ○ `WSDLToJava Error: org.apache.cxf.wsdl11.WSDLRuntimeException: Fail to create wsdl definition https://[seu_endereco]/webdesk/ECMDataServiceService`
- [Fluig - Plataforma - DES - Cadastro de serviço ocorre Connection timed out: connect](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891184516755-Fluig-Plataforma-DES-Cadastro-de-servi%C3%A7o-ocorre-Connection-timed-out-connect)
  - ○ `java.net.ConnectException: Connection timed out: connect AmbienteTOTVS Fluig Plataforma - Desenvolvimento sobre a Plataforma - Todas as versões`
  - ○ `WSDLToJava Error: org.apache.cxf.wsdl11.WSDLRuntimeException: Fail to create wsdl definition http://127.0.0.1:80/ws/INTEGRATION.apw`
- [Fluig - Plataforma - DES - Como Resolver o Erro "Cannot handle text/html content type" ao Consumir API no Fluig](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891505858323-Fluig-Plataforma-DES-Como-Resolver-o-Erro-Cannot-handle-text-html-content-type-ao-Consumir-API-no-Fluig)
  - ○ `com.fluig.authorize.client.exception.ClientOAuth2Exception: Cannot handle text/html content type. Supported content types include JSON, XML and URLEncodedat com.fluig.authorize.client.ClientOAuth2.execute(ClientOAuth2.ja`
  - ○ `Cannot handle text/html content type`
- [Fluig - Plataforma - DES - Como solucionar erro de "Rota não encontrada" ao incluir AD via API](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56890477832211-Fluig-Plataforma-DES-Como-solucionar-erro-de-Rota-n%C3%A3o-encontrada-ao-incluir-AD-via-API)
  - ○ `ao incluir AD via API ⏱️Tempo aproximado para leitura: 00:05:00 minOcorrênciaDurante a integração entre Logix e TOTVS Fluig via API, a tentativa de inclusão de um AD retorna o erro:`
- [Fluig - Plataforma - DES - Erro "Possible SQL Injection" ao consultar dataset customizado](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56867199273747-Fluig-Plataforma-DES-Erro-Possible-SQL-Injection-ao-consultar-dataset-customizado)
  - ○ `ao consultar dataset customizado Tempo aproximado para leitura: 00:01:00minDúvidaAo consultar um Dataset retorna o erro no console: Erro`
- [Fluig - Plataforma - DES - Erro "Read Timed Out" ao chamar um webservice CXF](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56867169975571-Fluig-Plataforma-DES-Erro-Read-Timed-Out-ao-chamar-um-webservice-CXF)
  - ○ `ao chamar um webservice CXF OcorrênciaOcorre o erro`
- [Fluig - Plataforma - DES - Erro ao editar página no TOTVS Fluig: "Ops, algo deu errado!"](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56890791381395-Fluig-Plataforma-DES-Erro-ao-editar-p%C3%A1gina-no-TOTVS-Fluig-Ops-algo-deu-errado)
  - ○ `Tempo aproximado para leitura: 00:02:00minDúvidaAo tentar editar a página no TOTVS Fluig, pode-se receber a mensagem de erro:`
  - ○ `Ops, algo deu errado! Aconteceu um erro inesperado. Entre em contato com o administrador da sua empresa." Esse problema está relacionado à incapacidade do sistema de localizar um layout específico no servidor.`
- [Fluig - Plataforma - DES - Erro wdk/MetaList na criação de novos formulários](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56892085086611-Fluig-Plataforma-DES-Erro-wdk-MetaList-na-cria%C3%A7%C3%A3o-de-novos-formul%C3%A1rios)
  - ○ `WFLYEJB0443: EJB 3.1 FR 13.3.3: BMT bean wdk/MetaList should complete transaction before returning.: javax.ejb.EJBTransactionRolledbackException: WFLYEJB0443: EJB 3.1 FR 13.3.3: BMT bean wdk/MetaList should complete tran`
  - ○ `java.lang.Exception: com.mysql.jdbc.exceptions.jdbc4.MySQLSyntaxErrorException: Table 'ml001030' already exists SoluçãoRetire o uso das palavras reservadas no HTML do formulário. Exemplo de uso correto - Campo formDocume`
- [Fluig - Plataforma - DES - Integração com RM/Protheus/Datasul não funciona ou parou de funcionar](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891219995155-Fluig-Plataforma-DES-Integra%C3%A7%C3%A3o-com-RM-Protheus-Datasul-n%C3%A3o-funciona-ou-parou-de-funcionar)
  - ○ `na consulta de webservice de dataset Fluig - Plataforma - DES - Erro`
- [Fluig - Plataforma - DES - Mensagem "Parâmetros informados para conexão são inválidos" sendo exibida](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56890781814803-Fluig-Plataforma-DES-Mensagem-Par%C3%A2metros-informados-para-conex%C3%A3o-s%C3%A3o-inv%C3%A1lidos-sendo-exibida)
  - ○ `Parâmetros informados para conexão são inválidos`
  - ○ `O servidor foi criado, mas ocorreu um erro ao tentar buscar informações. Após solucionado o problema, edite e grave novamente o servidor. Erro: Parâmetros informados para conexão são inválidos`
- [Fluig - Plataforma - DES - Para utilizar esta API é necessário habilitá-la. Entre em contato com o suporte Fluig.](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891201980435-Fluig-Plataforma-DES-Para-utilizar-esta-API-%C3%A9-necess%C3%A1rio-habilit%C3%A1-la-Entre-em-contato-com-o-suporte-Fluig)
  - ○ `Para utilizar esta API é necessário habilitá-la. Entre em contato com o suporte Fluig.2025-01-20 09:05:50,895 WARN com.fluig.component.UserJwtToken Could not generate the token with the following information: user: wcmad`
- [Fluig - Plataforma - DES - Por que ocorre erro 401 unauthorizated ao consultar o Dataset?](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891219497619-Fluig-Plataforma-DES-Por-que-ocorre-erro-401-unauthorizated-ao-consultar-o-Dataset)
  - ✅ `rest-client-401` `org.apache.cxf.transport.http.HTTPException: HTTP response '401: Unauthorized' when communicating with http://[seuip]/wsConsultaSQL/IwsConsultaSQL AmbienteTOTVS Fluig Plataforma - Desenvolvimentos - Todas as versões Solu`
  - ○ `org.apache.cxf.transport.http.HTTPException: HTTP response '401: Unauthorized' when communicating with http://[seuip]/wsConsultaSQL/IwsConsultaSQL AmbienteTOTVS Fluig Plataforma - Desenvolvimentos - Todas as versões`
- [Fluig - Plataforma - DES - Por que ocorre o erro java.lang.ClassNotFoundException ao consultar o dataset?](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891219900563-Fluig-Plataforma-DES-Por-que-ocorre-o-erro-java-lang-ClassNotFoundException-ao-consultar-o-dataset)
  - ○ `java.lang.ClassNotFoundException: br.com.totvs.WsConsultaSQL AmbienteTOTVS Fluig Plataforma - Desenvolvimentos - Todas as versões`
- [Fluig - Plataforma - DES - Wrapped com.progress.open4gl.Open4GLException: Error formatting message: null](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56867199270803-Fluig-Plataforma-DES-Wrapped-com-progress-open4gl-Open4GLException-Error-formatting-message-null)
  - ○ `javax.script.ScriptException: sun.org.mozilla.javascript.internal.WrappedException: Wrapped com.progress.open4gl.Open4GLException: Error formatting message: null. (Model#39) in Model at line number 39 AmbienteTOTVS Fluig`
  - ○ `com.progress.open4gl.Open4GLException: Error formatting message: null Tempo aproximado para leitura: 00:01:00minDúvidaAo executar um dataset em uma integração com Progress retorna o erro abaixo.`
  - ○ `javax.script.ScriptException: sun.org.mozilla.javascript.internal.WrappedException: Wrapped com.progress.open4gl.Open4GLException: Error formatting message: null. (Model#39) in Model at line number 39 AmbienteTOTVS Fluig`
  - ○ `Error formatting message: null`

## Plataforma · ECM

- [Fluig - Plataforma - ECM - Erro ao gerar a visualização do arquivo. Caso possua permissão, utilize a opção de download do documento](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891292420115-Fluig-Plataforma-ECM-Erro-ao-gerar-a-visualiza%C3%A7%C3%A3o-do-arquivo-Caso-possua-permiss%C3%A3o-utilize-a-op%C3%A7%C3%A3o-de-download-do-documento)
  - ○ `Connection failed and the session will be stopped: Connection refused (Connection refused): java.net.ConnectException: Connection refused (Connection refused) Se uma dessas mensagens for apresentada, há necessidade de co`
  - ○ `java.net.ConnectException: Connection refused (Connection refused) Se uma dessas mensagens for apresentada, há necessidade de configuração do proxy reverso.`
  - ○ `Erro ao gerar a visualização do arquivo. Caso possua permissão, utilize a opção de download do documento.`
- [Fluig - Plataforma - ECM - Erro ao tentar visualizar o documento: java.net.UnknownHostException: meufluig.com.br](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891194143635-Fluig-Plataforma-ECM-Erro-ao-tentar-visualizar-o-documento-java-net-UnknownHostException-meufluig-com-br)
  - ○ `java.net.UnknownHostException: meufluig.com.br Dúvida Ao tentar visualizar um documento na plataforma, o usuário recebe a seguinte mensagem:`
  - ○ `Erro ao gerar a visualização do arquivo. Caso possua permissão, utilize a opção de download do documento.`
  - ○ `Erro ao gerar a visualização do arquivo. Caso possua permissão, utilize a opção de download do documento." Acreditamos que a`
- [Fluig - Plataforma - ECM - Mensagem Connection failed and the session will be stopped](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891246090515-Fluig-Plataforma-ECM-Mensagem-Connection-failed-and-the-session-will-be-stopped)
  - ○ `Connection failed and the session will be stopped: Connection refused: connect: java.net.ConnectException: Connection refused: connect O que pode estar causando esse problema? Como resolver?AmbienteTOTVS Fluig Plataforma`
  - ○ `java.net.ConnectException: Connection refused: connect`
  - ○ `ERROR [com.totvs.technology.ecm.viewer.DocumentViewerUrlServlet] (default task-29) Connection failed and the session will be stopped: Connection refused: connect: java.net.ConnectException: Connection refused: connect`

## Plataforma · FDN

- [Fluig - Plataforma - FDN - Fluig não encontra o arquivo "version-client-1.6.0.jar"](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891840193043-Fluig-Plataforma-FDN-Fluig-n%C3%A3o-encontra-o-arquivo-version-client-1-6-0-jar)
  - ○ `Tempo aproximado para leitura: 00:01:00 minDúvida:Após a configuração de um novo servidor e instalação da plataforma, o Fluig não inicializa e no log é encontrado o erro: Caused by: java.io.EOFExceptionWFLYSRV0161: Faile`
  - ○ `Caused by: java.io.EOFExceptionWFLYSRV0161: Failed to get manifest for deployment "/C:/fluig/appserver/content/fluig-server.ear/lib/version-client-1.6.0.jar`
- [Fluig - Plataforma - FDN - Servidor de autenticação não está acessível](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891305025299-Fluig-Plataforma-FDN-Servidor-de-autentica%C3%A7%C3%A3o-n%C3%A3o-est%C3%A1-acess%C3%ADvel)
  - ○ `Para utilizar esta API é necessário habilitá-la. Entre em contato com o suporte Fluig.`
  - ○ `Could not generate the token with the following information: user: wcmadmin tenant: 0`
  - ○ `Servidor de autenticação não está acessível AmbienteTOTVS Fluig Plataforma - Configurações Técnicas - Todas as versõesCausa As mensagens ocorrem devido à existência de artefatos antigos dos aplicativos Beta (Pages, Forms`

## Plataforma · INS

- [Fluig - Plataforma - INS - A plataforma não está iniciando após a atualização](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891265405331-Fluig-Plataforma-INS-A-plataforma-n%C3%A3o-est%C3%A1-iniciando-ap%C3%B3s-a-atualiza%C3%A7%C3%A3o)
  - ✅ `update-failed` `ERROR EXECUTING UPDATES. EXECUTION FAIL.`
  - ○ `java.lang.Exception: DIRETÓRIO INEXISTENTE: C:\Volume_fluig\templates\tplmail ImportanteA partir da atualização Essential 1.6.5-190702 a plataforma passa a fazer uma validação de charset e collate do banco de dados antes`
- [Fluig - Plataforma - INS - Versão mínima para instalar atualização 1.7.0](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891282371475-Fluig-Plataforma-INS-Vers%C3%A3o-m%C3%ADnima-para-instalar-atualiza%C3%A7%C3%A3o-1-7-0)
  - ○ `=====================================================================================`
  - ○ `== Installed version of fluig is not compatible with the database. ==================`
  - ○ `== Can not upgrade to a version with the database version greater ===================`
  - ○ `== Can not upgrade to a version 1.7.x with the database version under Fluig 1.6.5 ===`
  - ○ `== For more information visit //TODO: Criar a pagina =========================`
  - ○ `=====================================================================================[...] O que estas mensagens estão indicando?AmbienteTOTVS Fluig Plataforma - Instalação - A partir da versão 1.7.0 (Lake)SoluçãoEssas m`

## Plataforma · MOB

- [Fluig - Plataforma - MOB - Não foi possível verificar os dados do servidor ao tentar acessar o My Fluig](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891234302739-Fluig-Plataforma-MOB-N%C3%A3o-foi-poss%C3%ADvel-verificar-os-dados-do-servidor-ao-tentar-acessar-o-My-Fluig)
  - ○ `Não foi possível verificar os dados do servidor`
- [Fluig - Plataforma - MOB -Erro inesperado durante a execução da operação. A causa específica não pode ser identificada.](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891877859091-Fluig-Plataforma-MOB-Erro-inesperado-durante-a-execu%C3%A7%C3%A3o-da-opera%C3%A7%C3%A3o-A-causa-espec%C3%ADfica-n%C3%A3o-pode-ser-identificada)
  - ○ `Erro inesperado durante a execução da operação. A causa específica não pode ser identificada.`

## Plataforma · WCM

- [Fluig - Plataforma - WCM - Erro ao fazer Deploy de Widget](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891520140819-Fluig-Plataforma-WCM-Erro-ao-fazer-Deploy-de-Widget)
  - ✅ `widget-duplicated` `Ocorreu um erro ao fazer o upload do arquivo: wcmapplicationcenter.duplicatedresource: com.fluig.wcm.core.exception.DuplicatedResourceException: wcmapplicationcenter.duplicatedresource AmbienteTOTVS Fluig Plataforma - WC`
  - ✅ `widget-duplicated` `com.fluig.wcm.core.exception.DuplicatedResourceException: wcmapplicationcenter.duplicatedresource AmbienteTOTVS Fluig Plataforma - WCM - Todas as versões`
- [Fluig - Plataforma - WCM - Erro ao trocar usuário que estava editando](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56867199337491-Fluig-Plataforma-WCM-Erro-ao-trocar-usu%C3%A1rio-que-estava-editando)
  - ○ `Erro ao trocar usuário que estava editando`
- [Fluig - Plataforma - WCM - Erro no log WFLYCTL0013: Operation ("add") failed - address](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56867169213715-Fluig-Plataforma-WCM-Erro-no-log-WFLYCTL0013-Operation-add-failed-address)
  - ○ `WFLYCTL0013: Operation ("add") failed - address: ([("deployment" => "helloWorld.war")]) - failure description: "WFLYDC0058: No deployment content with hash 12345678910aa111bb2131cc4151617119 is available in the deploymen`
