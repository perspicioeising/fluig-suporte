import { test } from "node:test";
import assert from "node:assert/strict";
import { splitReportSections } from "@/modules/support/report";

test("divide o relatório nas seções ## e mantém as ### dentro delas", () => {
  const md = "# Relatório\nGerado em hoje.\n\n## Ambiente\n- Java: 11\n\n## Log analisado\n- Arquivo: x\n\n### Reinícios\n- um";
  assert.deepEqual(splitReportSections(md), [
    { title: "", body: "# Relatório\nGerado em hoje." },
    { title: "Ambiente", body: "- Java: 11" },
    { title: "Log analisado", body: "- Arquivo: x\n\n### Reinícios\n- um" },
  ]);
});

test("sem seções, devolve só o cabeçalho", () => {
  assert.deepEqual(splitReportSections("# Título"), [{ title: "", body: "# Título" }]);
});
