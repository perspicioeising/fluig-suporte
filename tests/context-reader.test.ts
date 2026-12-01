import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readLineRange } from "../src/modules/support/context-reader";

const file = new File(["a\r\nb\nc\nd\ne"], "x.log");

describe("readLineRange", () => {
  it("devolve o intervalo pedido (1-based) e remove \\r", async () => {
    const r = await readLineRange(file, 2, 4);
    assert.equal(r.startLine, 2);
    assert.deepEqual(r.lines, ["b", "c", "d"]);
  });

  it("limita ao início e ao fim do arquivo", async () => {
    const r = await readLineRange(file, -3, 2);
    assert.deepEqual(r.lines, ["a", "b"]);
    const end = await readLineRange(file, 4, 99);
    assert.deepEqual(end.lines, ["d", "e"]);
  });
});
