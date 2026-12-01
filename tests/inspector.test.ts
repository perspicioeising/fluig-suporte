import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildRequestReport, fluigErrorMessage, groupFormFields } from "../src/modules/inspector/request";
import { datasetSearchPath, datasetSnippet, parseDatasetResult, toCsv } from "../src/modules/inspector/dataset";

const NOW = Date.parse("2026-12-10T12:00:00Z");

describe("inspetor: solicitação", () => {
  it("agrupa campos pai-filho e ordena os simples", () => {
    const g = groupFormFields([
      { field: "nome", value: "Ana" },
      { field: "item___2", value: "B" },
      { field: "item___1", value: "A" },
      { field: "qtd___1", value: "3" },
      { field: "cpf", value: "" },
    ]);
    assert.deepEqual(g.fields.map((f) => f.name), ["cpf", "nome"]);
    assert.equal(g.childTables[0].rows.length, 2);
    assert.deepEqual(g.childTables[0].columns, ["item", "qtd"]);
    assert.equal(g.childTables[0].rows[0].values.qtd, "3");
  });

  it("aponta solicitação aberta sem tarefa pendente e atividade automática", () => {
    const r = buildRequestReport(
      {
        request: {
          processInstanceId: 10,
          processId: "p",
          status: "OPEN",
          active: true,
          slaStatus: "EXPIRED",
          parentRequestId: 9,
          currentMovements: [{ state: { sequence: 5, stateName: "Integra ERP", bpmnType: "TASK_SERVICE" } }],
          formFields: [{ field: "a", value: "1" }],
        },
        tasks: { items: [{ movementSequence: 1, status: "COMPLETED", state: { stateName: "Início" } }] },
        histories: { items: [{ type: "MOVEMENT", date: "2026-11-01T10:00:00Z", state: { stateName: "Início" }, targetState: { stateName: "Integra ERP" } }] },
        attachments: { items: [] },
      },
      NOW,
    );
    const texts = r.hints.map((h) => h.text).join(" | ");
    assert.match(texts, /não há tarefa pendente/);
    assert.match(texts, /Integra ERP.*automática/);
    assert.match(texts, /Prazo \(SLA\) vencido/);
    assert.match(texts, /há 39 dias/);
    assert.match(texts, /subprocesso da solicitação 9/);
    assert.equal(r.history[0].to?.name, "Integra ERP");
  });

  it("tolera respostas vazias e lê mensagens de erro do Fluig", () => {
    const r = buildRequestReport({ request: {} });
    assert.equal(r.tasks.length, 0);
    assert.equal(r.hints.length, 0);
    assert.equal(fluigErrorMessage({ code: "X", detailedMessage: "Usuário sem permissão" }, 400), "Usuário sem permissão (X)");
    assert.equal(fluigErrorMessage(undefined, 502), "O Fluig respondeu HTTP 502.");
  });
});

describe("inspetor: dataset", () => {
  const q = {
    datasetId: "colleague",
    fields: ["colleagueName"],
    constraints: [{ field: "colleaguePK.colleagueId", initial: "admin", final: "admin", type: "MUST" as const }],
    orderBy: "colleagueName_DESC",
    limit: 5,
  };

  it("monta o caminho da API com campos, filtros e ordenação", () => {
    const p = datasetSearchPath(q);
    assert.match(p, /^\/dataset\/api\/v2\/dataset-handle\/search\?/);
    const u = new URLSearchParams(p.split("?")[1]);
    assert.equal(u.get("datasetId"), "colleague");
    assert.equal(u.get("constraintsField"), "colleaguePK.colleagueId");
    assert.equal(u.get("constraintsType"), "MUST");
    assert.equal(u.get("orderby"), "colleagueName_DESC");
    assert.equal(u.get("limit"), "5");
  });

  it("gera o código DatasetFactory equivalente", () => {
    const js = datasetSnippet(q);
    assert.match(js, /DatasetFactory\.createConstraint\("colleaguePK\.colleagueId", "admin", "admin", ConstraintType\.MUST\)/);
    assert.match(js, /\["colleagueName;desc"\]/);
    assert.match(js, /getDataset\("colleague"/);
  });

  it("lê o resultado e exporta CSV com ponto e vírgula", () => {
    const r = parseDatasetResult({ columns: ["a", "b"], values: [{ a: "1", b: null }, { a: "x;y", b: 2 }] });
    assert.ok(r);
    assert.equal(r.rows[1].b, "2");
    assert.equal(toCsv(r), 'a;b\r\n1;\r\n"x;y";2');
    assert.equal(parseDatasetResult("x"), null);
  });
});
