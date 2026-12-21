import { test } from "node:test";
import assert from "node:assert/strict";
import { formatSeconds, slowOperationMarkdown } from "../src/modules/support/slow-ops";

const T0 = Date.UTC(2026, 11, 18, 8, 1);

test("formatSeconds: segundos, minutos e horas legíveis", () => {
  assert.equal(formatSeconds(57), "57 s");
  assert.equal(formatSeconds(313), "5 min 13 s");
  assert.equal(formatSeconds(300), "5 min");
  assert.equal(formatSeconds(7500), "2 h 05 min");
});

test("slowOperationMarkdown: quantas vezes, por quanto tempo, período e datasets em linhas próprias", () => {
  const md = slowOperationMarkdown({
    name: "CustomizationManagerImpl.invokeFunction.createDataset",
    kind: "dataset",
    maxSeconds: 57,
    count: 922,
    totalSeconds: 11_520,
    firstEpochMs: T0,
    lastEpochMs: T0 + 9 * 3600_000,
    datasets: [
      { name: "ds_consulta_agenda_shiatsu", count: 776, maxSeconds: 57 },
      { name: "ds_inicia_processo_shiatsu", count: 122, maxSeconds: 56 },
    ],
    threads: ["default task-11491", "default task-11492"],
  });
  const lines = md.split("\n");
  assert.match(lines[0], /^- \*\*CustomizationManagerImpl\.invokeFunction\.createDataset\*\* — /);
  assert.match(md, /Executou \*\*922 vezes\*\*; a mais demorada levou \*\*57 s\*\*; somando todas, \*\*3 h 12 min\*\*\./);
  assert.match(md, /Entre 18\/12 08:01 e 18\/12 17:01\./);
  assert.match(md, /^ {2}- Datasets envolvidos:$/m);
  assert.match(md, /^ {4}- `ds_consulta_agenda_shiatsu`: 776 vezes, até 57 s$/m);
  assert.match(md, /^ {2}- Threads: `default task-11491`, `default task-11492`$/m);
  assert.ok(!md.includes("×"), "sem a notação 223×");
});

test("slowOperationMarkdown: em execução e uma só vez", () => {
  const md = slowOperationMarkdown({ name: "DatasetMetaListServiceBean.datasetSync", maxSeconds: 5400, count: 1, running: true });
  assert.match(md, /\*\*Ainda em execução\*\* quando o log terminou: o monitor registrou 1 vez, a mais longa há \*\*1 h 30 min\*\*\. Provável thread presa\./);
  const once = slowOperationMarkdown({ name: "X", maxSeconds: 40, count: 1, totalSeconds: 40 });
  assert.match(once, /Executou \*\*1 vez\*\*; a mais demorada levou \*\*40 s\*\*\./);
  assert.ok(!once.includes("somando"));
});
