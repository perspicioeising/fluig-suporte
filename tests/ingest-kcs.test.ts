import { test } from "node:test";
import assert from "node:assert/strict";
import { articleIdOf, comparableTitle, selectNewArticles } from "../scripts/ingest/kcs";

const row = (id: string, h: string, title: string, updated = "2026-12-01") => ({ id, h, title, body: "<p>texto</p>", html_url: `https://x.zendesk.com/hc/pt-br/articles/${id}-a`, updated });

test("articleIdOf e comparableTitle", () => {
  assert.equal(articleIdOf("https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891192511379-Fluig-Plataforma"), "56891192511379");
  assert.equal(comparableTitle("Fluig - Plataforma - BPM - Ação  não Executada!"), "fluig plataforma bpm acao nao executada");
});

test("selectNewArticles: só o que falta, sem repetir a Central atual nem entre help centers", () => {
  const rows = [
    row("1", "totvs-help", "Fluig - Plataforma - BPM - Já importado"),
    row("2", "totvs-help", "Fluig - Plataforma - ECM - Viewer antigo"),
    row("3", "totvslegado", "Fluig - Plataforma - ECM - Viewer antigo"),
    row("4", "totvslegado", "Fluig - Plataforma - BPM - Título igual de outra fonte"),
    row("5", "totvsexterno", "Fluig - Identity - Licenças"),
    row("6", "totvslegado", "Fluig - Identity - Licenças"),
    { ...row("7", "totvs-help", "Fluig - Plataforma - DES - Sem corpo"), body: "" },
  ];
  const { picked, skipped } = selectNewArticles(rows, {
    urls: ["https://centraldeatendimento.totvs.com/hc/pt-br/articles/1-x"],
    titles: ["Fluig – Plataforma – BPM – Título igual de outra fonte"],
  });
  assert.deepEqual(picked.map((r) => r.id).sort(), ["2", "5"]);
  assert.equal(skipped["já na base"], 2);
  assert.equal(skipped["repete a Central atual"], 1);
  assert.equal(skipped["título repetido entre help centers"], 1);
  assert.equal(skipped["sem corpo ou sem URL"], 1);
});
