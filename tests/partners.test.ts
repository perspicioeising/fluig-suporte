import { test } from "node:test";
import assert from "node:assert/strict";
import { partnerDatasetsInAnalysis, partnerDatasetsInText, partnerLabel, partnerNote, partnerOfDataset } from "../src/modules/support/partners";
import { slowOperationMarkdown } from "../src/modules/support/slow-ops";
import type { AnalysisResult } from "../src/modules/support/stream-reader";

test("partnerOfDataset: prefixo ds_dpf é o Admissão Digital da Digite (sem diferenciar maiúsculas)", () => {
  const p = partnerOfDataset("ds_dpf_candidato");
  assert.equal(p?.product, "Admissão Digital");
  assert.equal(p?.partner, "Digite");
  assert.equal(partnerOfDataset("DS_DPF_Documentos")?.id, "digite-admissao");
  assert.equal(partnerOfDataset("ds_agenda_shiatsu"), null);
  assert.equal(partnerOfDataset("meu_ds_dpf"), null, "só como prefixo");
  assert.equal(partnerLabel(p!), "Admissão Digital (Digite)");
  assert.match(partnerNote(p!), /ds_dpf.*Admissão Digital.*Digite/);
});

test("partnerDatasetsInText: acha o dataset dentro do nome da operação e de parâmetros", () => {
  assert.deepEqual(
    partnerDatasetsInText("DatasetFactory.getDataset.ds_dpf_candidato executou por 40 segundos").map((x) => x.dataset),
    ["ds_dpf_candidato"],
  );
  assert.deepEqual(partnerDatasetsInText("params: [ds_dpf_a, x_ds_dpf_b]").map((x) => x.dataset), ["ds_dpf_a"]);
  assert.equal(partnerDatasetsInText("nada aqui").length, 0);
});

test("partnerDatasetsInAnalysis: junta operações lentas, erros e eventos, sem repetir", () => {
  const result = {
    slowOperations: [{ name: "DatasetFactory.getDataset.ds_dpf_candidato", maxSeconds: 40, count: 2, severity: "media", firstLine: 1, datasets: [{ name: "ds_dpf_candidato", count: 2, maxSeconds: 40 }] }],
    slowAttention: [],
    summary: { errorGroups: [{ sample: "Erro no dataset DS_DPF_CANDIDATO e ds_dpf_documentos" }] },
    findings: [],
    keptErrorEvents: [{ message: "falha em ds_dpf_documentos" }],
  } as unknown as AnalysisResult;
  const found = partnerDatasetsInAnalysis(result);
  assert.equal(found.length, 1);
  assert.deepEqual(found[0].datasets, ["ds_dpf_candidato", "ds_dpf_documentos"]);
  assert.deepEqual(partnerDatasetsInAnalysis(null), []);
});

test("relatório: o dataset do parceiro sai identificado na operação lenta", () => {
  const md = slowOperationMarkdown({ name: "X", maxSeconds: 40, count: 1, datasets: [{ name: "ds_dpf_candidato", count: 1, maxSeconds: 40 }] });
  assert.match(md, /`ds_dpf_candidato`: 1 vez, até 40 s — Admissão Digital \(Digite\)/);
});
