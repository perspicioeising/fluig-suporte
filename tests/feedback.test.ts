import { test } from "node:test";
import assert from "node:assert/strict";
import { anonymize } from "../src/modules/feedback/anonymize";
import { summarize, testCasesCsv } from "../src/modules/feedback/stats";
import { FeedbackInputSchema, ReviewFiltersSchema } from "../src/modules/feedback/schemas";

test("anonimização: tira dado de cliente e mantém a documentação oficial", () => {
  const out = anonymize(
    "Usuário luan.santos@sebraemg.com.br (CPF 123.456.789-09, CNPJ 12.345.678/0001-90) no 10.0.0.12 " +
      "acessou https://oncoclinicas.fluig.cloudtotvs.com.br/portal/p/1 com password=abc123; ver https://tdn.totvs.com/pages/viewpage.action?pageId=1",
  );
  assert.ok(!out.includes("luan.santos"));
  assert.ok(out.includes("<e-mail>") && out.includes("<cpf>") && out.includes("<cnpj>") && out.includes("<ip>"));
  assert.ok(out.includes("https://<servidor>/portal/p/1"));
  assert.ok(out.includes("https://tdn.totvs.com/pages/viewpage.action?pageId=1"));
  assert.ok(!out.includes("abc123"));
});

test("métricas por tela e motivos", () => {
  const s = summarize([
    { surface: "assistente", rating: 1, reason: null },
    { surface: "assistente", rating: -1, reason: "incompleta" },
    { surface: "log", rating: -1, reason: "incompleta" },
    { surface: "log", rating: -1, reason: "fonte" },
  ]);
  assert.equal(s.total, 4);
  assert.equal(s.bad, 3);
  assert.deepEqual(s.bySurface.find((x) => x.surface === "assistente"), { surface: "assistente", total: 2, good: 1, bad: 1, goodPct: 50 });
  assert.equal(s.bySurface.find((x) => x.surface === "catalogo")?.goodPct, null);
  assert.deepEqual(s.reasons, [
    { reason: "incompleta", count: 2 },
    { reason: "fonte", count: 1 },
  ]);
});

test("CSV dos casos de teste escapa ; e aspas", () => {
  const csv = testCasesCsv([{ question: 'Como "turbinar"; o Fluig?', review_note: "Citar as 10 dicas", sources: [{ url: "https://tdn.totvs.com/x" }], answer: "linha 1\nlinha 2" }]);
  const [, row] = csv.replace("\uFEFF", "").split("\r\n");
  assert.equal(row, '"Como ""turbinar""; o Fluig?";Citar as 10 dicas;https://tdn.totvs.com/x;linha 1 linha 2');
});

test("entrada da avaliação e filtros da revisão são validados", () => {
  assert.equal(FeedbackInputSchema.safeParse({ surface: "assistente", messageKey: "m1", rating: 1 }).success, true);
  assert.equal(FeedbackInputSchema.safeParse({ surface: "outra", messageKey: "m1", rating: 1 }).success, false);
  assert.equal(FeedbackInputSchema.safeParse({ surface: "log", messageKey: "m1", rating: 5 }).success, false);
  const f = ReviewFiltersSchema.parse({ tela: "x", nota: "ruim", pagina: "abc" });
  assert.equal(f.tela, undefined);
  assert.equal(f.nota, "ruim");
  assert.equal(f.pagina, 1);
  assert.equal(f.status, "novo");
  assert.equal(ReviewFiltersSchema.parse({ status: "todas" }).status, "todas");
  assert.equal(ReviewFiltersSchema.parse({ status: "xyz" }).status, "novo");
});
