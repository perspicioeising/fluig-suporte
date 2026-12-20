import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createIssueAccumulator } from "../src/modules/support/known-issues";
import type { LogEvent } from "../src/modules/support/log-parser";
import { describeSlowOperation, parseSlow, slowKind } from "../src/modules/support/slow-ops";

let n = 0;
function ev(level: LogEvent["level"], thread: string, message: string, category = "com.fluig.monitoring.jschronos.JSChronos"): LogEvent {
  n++;
  return { line: n, timestamp: "", epochMs: 1_700_000_000_000 + n * 1000, level, category, thread, message, detail: "" };
}

describe("operações lentas do JSChronos (casos do suporte)", () => {
  it("lê 'ja esta sendo executado' com thread e dataset; avisos repetidos não somam no total", () => {
    const acc = createIssueAccumulator();
    const msg = (s: number) =>
      `CustomizationManagerImpl.invokeFunction.createDataset ja esta sendo executado por ${s} segundos params: [null, Thread = FluigDefaultScheduler_Worker-4, datasetId = processHistory]]`;
    acc.feed(ev("WARN", "JSChronos.CustomizationManagerImpl.invokeFunction.createDataset", msg(171004)));
    acc.feed(ev("WARN", "JSChronos.CustomizationManagerImpl.invokeFunction.createDataset", msg(171064)));
    const [op] = acc.slowOperations();
    assert.equal(op.name, "CustomizationManagerImpl.invokeFunction.createDataset");
    assert.equal(op.running, true);
    assert.equal(op.kind, "dataset");
    assert.equal(op.maxSeconds, 171064);
    assert.equal(op.count, 2);
    assert.equal(op.totalSeconds, 0);
    assert.deepEqual(op.threads, ["FluigDefaultScheduler_Worker-4"]);
    assert.deepEqual(op.datasets, [{ name: "processHistory", count: 2, maxSeconds: 171064 }]);
    assert.match(describeSlowOperation(op), /AINDA EM EXECUÇÃO: provável thread presa/);
  });

  it("(a) sincronização de dataset: o nome vem do 'Fim da sincronização' (INFO, mesma thread)", () => {
    const acc = createIssueAccumulator();
    acc.feed(ev("WARN", "EJB default - 3", "DatasetMetaListServiceBean.datasetSync executou por 2520 segundos"));
    acc.feedInfo(ev("INFO", "EJB default - 3", "Fim da sincronização do Dataset : dsFuncionario", "com.fluig.bpm.service.DatasetMetaListServiceBean"));
    acc.feed(ev("WARN", "EJB default - 3", "DatasetMetaListServiceBean.datasetSync executou por 2318 segundos"));
    acc.feedInfo(ev("INFO", "EJB default - 3", "Fim da sincronização do Dataset : dsEmpresas", "com.fluig.bpm.service.DatasetMetaListServiceBean"));
    const [op] = acc.slowOperations();
    assert.equal(op.kind, "sincronizacao");
    assert.equal(op.totalSeconds, 4838);
    assert.deepEqual(op.datasets?.map((d) => d.name), ["dsFuncionario", "dsEmpresas"]);
  });

  it("(b) dataset entre 5 e 30 s fica em atenção (não é lenta); 5 s ou menos fica de fora; acima de 30 s é lenta", () => {
    const acc = createIssueAccumulator();
    acc.feed(ev("WARN", "default task-35", "CustomizationManagerImpl.invokeFunction.createDataset executou por 6 segundos"));
    acc.feed(ev("WARN", "default task-35", "params: [[[Ljava.lang.String;@7cec0760, null], Thread = default task-35, datasetId = dsChecklistCRUD]"));
    acc.feedInfo(ev("INFO", "default task-36", "CustomizationManagerImpl.invokeFunction.displayFields executou por 5 segundos"));
    acc.feedInfo(ev("INFO", "default task-37", "Solr.query executou por 20 segundos"));
    acc.feedInfo(ev("INFO", "default task-38", "DatasetFactory.getDataset.dsLento executou por 31 segundos"));
    assert.deepEqual(acc.slowOperations().map((o) => o.name), ["DatasetFactory.getDataset.dsLento"]);
    const attention = acc.slowAttention();
    assert.deepEqual(attention.map((o) => o.name), ["CustomizationManagerImpl.invokeFunction.createDataset"]);
    assert.deepEqual(attention[0].datasets?.map((d) => d.name), ["dsChecklistCRUD"]);
  });

  it("(b2) em execução conta como lenta mesmo abaixo de 30 s", () => {
    const acc = createIssueAccumulator();
    acc.feedInfo(ev("WARN", "default task-40", "CustomizationManagerImpl.invokeFunction.createDataset ja esta sendo executado por 20 segundos params: [[x], Thread = default task-40, datasetId = dsX]"));
    assert.equal(acc.slowOperations().length, 1);
    assert.equal(acc.slowAttention().length, 0);
  });

  it("(c) servicetask é tarefa de processo; o processo vem dos parâmetros", () => {
    const acc = createIssueAccumulator();
    acc.feed(ev("WARN", "default task-323", "CustomizationManagerImpl.invokeFunction.servicetask64 executou por 565 segundos"));
    acc.feed(ev("WARN", "default task-323", "params: [[Process id =  alteracao_de_preco, Process Version = 23, Process Current UserId = usuario.user], Thread = default task-323, datasetId = workflowColleagueRole]"));
    const [op] = acc.slowOperations();
    assert.equal(op.kind, "processo");
    assert.deepEqual(op.processes, ["alteracao_de_preco"]);
    assert.deepEqual(op.datasets?.map((d) => d.name), ["workflowColleagueRole"]);
    assert.deepEqual(op.threads, ["default task-323"]);
  });

  it("(d) getDataset: o dataset é o próprio nome; a thread fica registrada para seguir no log", () => {
    const acc = createIssueAccumulator();
    acc.feed(ev("WARN", "default task-39", "DatasetFactory.getDataset.ds_RMConsulta executou por 32 segundos"));
    const [op] = acc.slowOperations();
    assert.equal(op.kind, "consulta");
    assert.deepEqual(op.datasets?.map((d) => d.name), ["ds_RMConsulta"]);
    assert.deepEqual(op.threads, ["default task-39"]);
  });

  it("tipos e leitura das linhas", () => {
    assert.equal(slowKind("CustomizationManagerImpl.invokeFunction.beforeTaskSave"), "customizacao");
    assert.equal(slowKind("Indexer.commit"), "outro");
    assert.equal(parseSlow("algo qualquer"), null);
    assert.equal(parseSlow("X.y executou por 2 minutos")?.seconds, 120);
  });
});
