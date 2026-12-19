import { test } from "node:test";
import assert from "node:assert/strict";
import { groupConversations, textForCopy } from "../src/modules/assistant/copy-text";

test("copiar: tira as citações e mantém código", () => {
  const md = [
    "O artigo 10 dicas [1] reúne as orientações [2, 3].",
    "- Configure o pool [1][4].",
    "Use `lista[1]` no script.",
    "```js",
    "const x = arr[1];",
    "```",
    "Veja [o TDN](https://tdn.totvs.com) [5].",
  ].join("\n");
  assert.equal(
    textForCopy(md),
    ["O artigo 10 dicas reúne as orientações.", "- Configure o pool.", "Use `lista[1]` no script.", "```js", "const x = arr[1];", "```", "Veja [o TDN](https://tdn.totvs.com)."].join("\n"),
  );
});

test("conversas agrupadas por período e, antes de 7 dias, por mês", () => {
  const now = new Date(2026, 11, 19, 15, 0).getTime();
  const at = (d: Date) => ({ updated_at: d.toISOString() });
  const groups = groupConversations(
    [at(new Date(2026, 11, 19, 9)), at(new Date(2026, 11, 18, 9)), at(new Date(2026, 11, 15, 9)), at(new Date(2026, 11, 2, 9)), at(new Date(2026, 10, 20, 9)), at(new Date(2026, 10, 3, 9))],
    now,
  );
  assert.deepEqual(groups.map((g) => [g.label, g.items.length]), [["Hoje", 1], ["Ontem", 1], ["Últimos 7 dias", 1], ["Dezembro de 2026", 1], ["Novembro de 2026", 2]]);
});
