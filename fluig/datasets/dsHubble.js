// Dataset dsHubble: ponte server-side entre o widget hubble_painel e a API do Fluig Hubble.
// O token do Fluig Hubble fica no Cadastro de Serviços do Fluig (serviço "hubble", Custom Authentication,
// "Authorization:Bearer <token>") e nunca chega ao navegador. Motor Rhino: sintaxe ES5.
//
// Constraints de entrada:
//   acao    = monitoramento | assistente | log | dataset | chat-log | solucoes | citacoes | monitoramento-completo
//   payload = JSON (texto) com a pergunta, o histórico e, no "log", o contexto da análise
// Saída: coluna RESULT (JSON devolvido pelo Fluig Hubble) ou ERROR.
//
// Opcional: restringir o uso a grupos do Fluig (ex.: ["administradores", "ti"]). Vazio = todos os
// usuários logados que veem a página do widget.
var GRUPOS_PERMITIDOS = [];

var SERVICO = "hubble";
var ROTAS = {
  monitoramento: { endpoint: "/api/widget/v1/monitoring", method: "get" },
  assistente: { endpoint: "/api/widget/v1/assistant", method: "post" },
  log: { endpoint: "/api/widget/v1/log-chat", method: "post" },
  dataset: { endpoint: "/api/widget/v1/dataset-explain", method: "post" },
  // Widget Fluig Hubble (Análise de logs e Monitoramento completos, como na tela do Fluig Hubble).
  "chat-log": { endpoint: "/api/widget/v1/support-chat", method: "post" },
  solucoes: { endpoint: "/api/widget/v1/solutions", method: "post" },
  citacoes: { endpoint: "/api/widget/v1/log-citations", method: "post" },
  "monitoramento-completo": { endpoint: "/api/widget/v1/monitoring-full", method: "get" }
};

function createDataset(fields, constraints, sortFields) {
  var dataset = DatasetBuilder.newDataset();
  try {
    var acao = obterParametro(constraints, "acao");
    var rota = Object.prototype.hasOwnProperty.call(ROTAS, acao) ? ROTAS[acao] : null;
    if (!rota) throw "Ação inválida: " + acao + ".";
    if (!usuarioPermitido()) throw "Seu usuário não tem permissão para usar o Fluig Hubble.";

    var data = {
      serviceCode: SERVICO,
      endpoint: rota.endpoint,
      method: rota.method,
      timeoutService: "120",
      options: { encoding: "UTF-8", mediaType: "application/json" },
      headers: { "Content-Type": "application/json;charset=UTF-8" }
    };
    if (rota.method === "post") {
      var payload = obterParametro(constraints, "payload");
      if (!payload) throw "Pergunta não informada.";
      // Valida o JSON antes de enviar (o corpo segue como texto em strParams).
      JSON.parse(payload);
      data.strParams = payload;
    }

    var vo = fluigAPI.getAuthorizeClientService().invoke(JSON.stringify(data));
    var result = vo.getResult();
    if (result == null || String(result) === "") throw "O Fluig Hubble não respondeu. Confira o serviço hubble no Cadastro de Serviços.";

    dataset.addColumn("RESULT");
    dataset.addRow(new Array(String(result)));
  } catch (err) {
    dataset = DatasetBuilder.newDataset();
    dataset.addColumn("ERROR");
    dataset.addRow(new Array(String(err)));
  }
  return dataset;
}

// Lê o initialValue da constraint pelo nome do campo (doc oficial: propriedades fieldName/initialValue).
function obterParametro(constraints, campo) {
  if (constraints != null) {
    for (var i = 0; i < constraints.length; i++) {
      var nome = String(constraints[i].fieldName).trim().toLowerCase();
      if (nome === String(campo).toLowerCase()) return String(constraints[i].initialValue);
    }
  }
  return "";
}

// Sem grupos configurados, libera. Com grupos, consulta o dataset nativo colleagueGroup pela PK
// (empresa + usuário) e confere se o usuário logado está em algum dos grupos.
function usuarioPermitido() {
  if (GRUPOS_PERMITIDOS.length === 0) return true;
  var usuario = String(getValue("WKUser"));
  var empresa = String(getValue("WKCompany"));
  var filtros = [
    DatasetFactory.createConstraint("colleagueGroupPK.companyId", empresa, empresa, ConstraintType.MUST),
    DatasetFactory.createConstraint("colleagueGroupPK.colleagueId", usuario, usuario, ConstraintType.MUST)
  ];
  var grupos = DatasetFactory.getDataset("colleagueGroup", ["colleagueGroupPK.groupId"], filtros, null);
  for (var i = 0; i < grupos.rowsCount; i++) {
    var grupo = String(grupos.getValue(i, "colleagueGroupPK.groupId"));
    if (GRUPOS_PERMITIDOS.indexOf(grupo) >= 0) return true;
  }
  return false;
}
