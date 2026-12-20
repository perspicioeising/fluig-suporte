# Cenários de validação dos arquivos de configuração

Levantamento feito na base de conhecimento (TDN + Central de Atendimento): 146 documentos citam
`standalone.xml`, `domain.xml`, `host.xml` ou `standalone.conf`. Abaixo, os que descrevem um valor
**verificável no próprio arquivo** e viram regra. Guias de instalação/atualização e procedimentos
sem valor conferível ficaram de fora.

Legenda: ✅ implementado · 🆕 pendente (depende do log ou de informação que não está no arquivo) · Arquivo: S = standalone.xml (2.0+), D = domain.xml, H = host.xml, C = standalone.conf

## Desempenho e dimensionamento

| # | Cenário | O que conferir | Arquivo | Artigo |
|---|---|---|---|---|
| 1 | ✅ Pool do FluigDS/FluigDSRO baixo | `max-pool-size` abaixo de 300 (padrão da mídia: 20/15) | S, D | 10 dicas para turbinar · CON - Como configurar o dimensionamento de pools dos datasources |
| 2 | 🆕 AppDS com muitas customizações | `max-pool-size` do AppDS no padrão (15) quando há datasets/customizações pesados no log | S, D | CON - dimensionamento de pools · CON - Mensagem "Could not open connection" |
| 3 | ✅ Filas assíncronas no padrão | `strict-max-pool`: slsb/permission/mdb abaixo de 50, multi abaixo de 60 | S, D | 10 dicas para turbinar |
| 4 | ✅ Memória máxima baixa | heap `max-size` / `-Xmx` abaixo de 4g (homologação/produção) | H, C | 10 dicas · CON - Plataforma lenta para iniciar · CON - Como alterar o tamanho de memória |
| 5 | ✅ Memória máxima acima de 12g | acima de 12g não há ganho; crescer na horizontal | H, C | 10 dicas para turbinar |
| 6 | ✅ Folga de RAM | -Xmx + 2g + 4g do SO cabem na RAM informada | H, C | 10 dicas · Modelo de dimensionamento |
| 7 | ✅ MaxMetaspaceSize baixo | abaixo de 2g | H, C | 10 dicas para turbinar |
| 8 | ✅ Memória inicial alterada | heap `size`/`-Xms` diferente de 2g (o artigo não recomenda mexer) | H, C | 10 dicas para turbinar |
| 9 | 🆕 Aguardar deploy completo | `FLUIG_WAIT_FULL_DEPLOY` ausente/false quando há telas quebradas logo após subir | S, D | CON - Como fazer a plataforma aguardar o deploy |

## HTTPS e segurança

| # | Cenário | O que conferir | Arquivo | Artigo |
|---|---|---|---|---|
| 10 | ✅ Só TLSv1.3 | `https-listener enabled-protocols="TLSv1.3"` sem TLSv1.2 → "Fluig can't be reached"; Windows Server < 2022 não suporta 1.3 | S, D | CON - Falha de acesso no Fluig após configurar HTTPS · Níveis de segurança no HTTPS |
| 11 | ✅ Protocolos antigos | TLSv1 / TLSv1.1 habilitados | S, D | Configuração de níveis de segurança no HTTPS |
| 12 | ✅ HTTPS sem max-post-size | `https-listener` sem `max-post-size` → upload > 10 MB falha | S, D | CON - Upload de arquivo maior que 10mb quando o ambiente é HTTPS |
| 13 | ✅ Limites de upload diferentes | `max-post-size` do http ≠ https | S, D | Como aumentar o limite de upload · WCM - 413 Request Entity Too Large |
| 14 | ✅ HTTPS sem DH 2048 | HTTPS na plataforma e sem `-Djdk.tls.ephemeralDHKeySize=2048` | S+C | Configuração de níveis de segurança no HTTPS |
| 15 | ✅ CORS aberto | `Access-Control-Allow-Origin` = `*` | S, D | CORS (Cross-origin Resource Sharing) |
| 16 | ✅ Senha do banco em texto | `<password>` no datasource em vez de security-domain encriptado | S, D | Encriptação de senha do banco de dados · CON - Como ocultar a senha do banco |
| 17 | ✅ Usuário privilegiado | `root`/`sa`/`admin` no datasource | S, D | Boas práticas de segurança |
| 18 | 🆕 Login JWT ausente | `FoundationJwtLoginModule` ausente no `<authentication>` → "Invalid security token provided" | S, D | CON - Mensagem "Invalid security token provided" |

## Rede e integrações

| # | Cenário | O que conferir | Arquivo | Artigo |
|---|---|---|---|---|
| 19 | ✅ wsdl-host fixo | `<wsdl-host>` com IP em vez de `jbossws.undefined.host`; com HTTPS, falta `wsdl-uri-scheme`/`wsdl-secure-port` | S, D | CON - Chamada de webservice não funciona com IP externo, interno ou HTTPS |
| 20 | ✅ Proxy reverso sem forwarding | `proxy-address-forwarding` ausente quando há proxy/balanceador | S, D | Proxy reverso · Load balance com Apache/NGINX |
| 21 | ✅ Proxy de saída incompleto | `http.proxyHost` sem `https.proxyHost` (ou sem porta) | S, D | Como configurar a plataforma para passar por um Proxy |
| 22 | ✅ SNI desabilitado | `-Djsse.enableSNIExtension=false` (último recurso; afeta Identity) | H, C | CON - Como desabilitar o SNI na plataforma |
| 23 | 🆕 FLUIG_URL × endereço | `FLUIG_URL` com IP interno/porta quando o acesso é por domínio | S, D | Configurações da plataforma · Como trocar o IP do servidor |

## Banco de dados

| # | Cenário | O que conferir | Arquivo | Artigo |
|---|---|---|---|---|
| 24 | ✅ MySQL 8 sem allowPublicKeyRetrieval | URL MySQL sem `allowPublicKeyRetrieval=true` (com `useSSL=false`) → Fluig não inicia | S, D | CON - Falha na inicialização do Fluig com MySQL (Public Key Retrieval) |
| 25 | ✅ useSSL malformado | valor de `useSSL` diferente de true/false/yes/no (ex.: `false?}`) | S, D | ANA - Erro ao importar dados para o Analytics (useSSL) |
| 26 | 🆕 Customização usando FluigDS | datasource de customização apontando para a base da plataforma / datasets usando FluigDS em vez de AppDS | S, D (+log) | Datasets acessando banco de dados externo · CON - Perda de conexão com o banco |
| 27 | ✅ useSSL=false | tráfego com o banco sem criptografia | S, D | CON - Public Key Retrieval (recomenda SSL em produção) |
| 28 | ✅ Validação de conexão desligada | sem `valid-connection-checker` / `validate-on-match` → conexões mortas após queda do banco | S, D | ARQ - A plataforma reinicia intermitentemente |

## Logs

| # | Cenário | O que conferir | Arquivo | Artigo |
|---|---|---|---|---|
| 29 | ✅ server.log diário e grande | `FILE` como `periodic-rotating-file-handler` (um por dia); sugerir `size-rotating-file-handler` 5120k × 20 | S, D | CON - Como diminuir o tamanho e quantidade do arquivo de log |
| 30 | ✅ Rotação por tamanho abaixo do mínimo | `rotate-size` < 5120k ou `max-backup-index` < 20 | S, D | CON - Como diminuir o tamanho e quantidade do arquivo de log |
| 31 | 🆕 Nível INFO gerando volume | root-logger e console em INFO quando o problema é espaço em disco (sugestão: WARN + loggers específicos) | S, D | ARQ - Diminuindo o tamanho de log da plataforma |
| 32 | ✅ DEBUG esquecido | handler `FILE` ou root em DEBUG/TRACE/ALL (só temporário) | S, D | CON - Como habilitar log no modo DEBUG |
| 33 | ✅ Logs do Fluig suprimidos | workflow/customization/dataset em ERROR/OFF → "logs não aparecem" | S, D | FDN - Logs de erro não estão aparecendo |
| 34 | 🆕 Log secundário (Windows) | `fluig-stdout` grande — conferir `service.bat` (fora dos XML; só orientação) | — | CON - Como desabilitar a geração de log secundário |

## Estabilidade e coerência

| # | Cenário | O que conferir | Arquivo | Artigo |
|---|---|---|---|---|
| 35 | ✅ Tempo de transação | `coordinator-environment default-timeout` diferente de 300 (muito alto segura recursos; muito baixo aborta processos) | S, D | Configuração do tempo de transação · Como alterar o timeout da plataforma |
| 36 | ✅ Depuração ativa | `-Xdebug` / `-Xrunjdwp` fora de comentário | H, C | CON - Plataforma lenta para iniciar (exemplo com debug) |
| 37 | 🆕 Fuso horário | `-Duser.timezone` diferente do esperado / ausente quando há hora errada | H, S, C | CON - Hora incorreta no Fluig |
| 38 | ✅ Codificação | sem `-Dfile.encoding=utf8` → caracteres especiais | H, C | ARQ - Problemas com caracteres especiais na publicação em Linux |
| 39 | 🆕 XML com caractere especial | `&`, `<`, `"` sem escape em valores (o servidor não inicia) | S, D, H | CON - Caracteres especiais impedindo a inicialização |
| 40 | ✅ Arquivo × versão | standalone.xml em < 2.0; domain/host.xml em 2.0+ | todos | Atualização Voyager (2.0) |
| 41 | ✅ Par incompleto | domain.xml sem host.xml (ou o contrário) na mesma análise | D, H | — |

## Comparação entre dois arquivos (implementada: aba "Comparar dois arquivos")

Comparar dois arquivos do mesmo tipo (ex.: produção × homologação, ou dois nós do cluster) e mostrar
as diferenças por assunto: memória, pools, filas, HTTPS, datasources que só existem em um lado,
loggers e propriedades. Diferenças naturais (IP, nome do servidor, URL/usuário do banco) aparecem
separadas e esmaecidas.
