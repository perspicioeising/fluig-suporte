import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { parseLog } from "@/modules/support/log-parser";
import { analyzeEvents } from "@/modules/support/log-analysis";
import { createLineIndexer, seekLine } from "@/modules/support/line-index";
import { readEventAt, readLineRange } from "@/modules/support/context-reader";
import { analyzeLogFile } from "@/modules/support/stream-reader";

describe("níveis do java.util.logging", () => {
  const log = [
    "2026-12-11 09:50:17,739 SEVERE [org.apache.pdfbox.NonSequentialPDFParser] (task-1) Can't find the object 1 0",
    "2026-12-11 09:50:18,000 WARNING [javax.mail] (mailsender-1) expected resource not found",
    "2026-12-11 09:50:19,000 FINE [x] (t) detalhe",
    "2026-12-11 09:50:20,000 INFO  [y] (t) normal",
  ].join("\n");

  test("SEVERE conta como erro e WARNING como aviso, guardando o rótulo original", () => {
    const { events } = parseLog(log);
    assert.deepEqual(events.map((e) => e.level), ["ERROR", "WARN", "DEBUG", "INFO"]);
    assert.deepEqual(events.map((e) => e.rawLevel), ["SEVERE", "WARNING", "FINE", undefined]);
    const s = analyzeEvents(events);
    assert.equal(s.counts.ERROR, 1);
    assert.equal(s.counts.WARN, 1);
    assert.equal(s.errorGroups.length, 2);
  });
});

/** Texto com acentos (bytes multibyte), CRLF e linhas de tamanhos variados. */
function sampleText(lines: number) {
  return Array.from({ length: lines }, (_, i) => `linha ${i + 1} ação ${"é".repeat(i % 13)}`).join(i2crlf);
}
const i2crlf = "\r\n";

describe("índice de linhas", () => {
  test("aponta o byte exato de início das linhas, em blocos de qualquer tamanho", () => {
    const text = sampleText(2_345);
    const bytes = new TextEncoder().encode(text);
    const indexer = createLineIndexer(100);
    for (let i = 0; i < bytes.length; i += 777) indexer.push(bytes.subarray(i, i + 777));
    const index = indexer.result();
    assert.equal(index.offsets.length, 24); // linhas 1, 101, ..., 2301
    const decoder = new TextDecoder();
    for (const line of [1, 100, 101, 250, 2301, 2345]) {
      const { byte, line: at } = seekLine(index, line);
      assert.ok(at <= line && line - at < 100);
      const firstLine = decoder.decode(bytes.subarray(byte, byte + 40)).split("\r\n")[0];
      assert.equal(firstLine.split(" ")[1], String(at), `linha ${line}`);
    }
  });

  test("readLineRange com índice devolve o mesmo trecho que a leitura desde o início", async () => {
    const text = sampleText(30_000);
    const file = new Blob([text]) as File;
    const indexer = createLineIndexer(1_000);
    indexer.push(new TextEncoder().encode(text));
    const index = indexer.result();
    for (const [from, to] of [[1, 5], [999, 1_003], [12_345, 12_360], [29_990, 30_010]] as const) {
      const withIndex = await readLineRange(file, from, to, undefined, index);
      const plain = await readLineRange(file, from, to);
      assert.deepEqual(withIndex, plain, `${from}-${to}`);
      assert.equal(withIndex.lines[0].split(" ")[1], String(from));
    }
  });

  test("guarda todas as ocorrências e lê qualquer uma do arquivo igual à análise", async () => {
    const lines: string[] = [];
    for (let i = 0; i < 30_000; i++) {
      lines.push(`2026-07-09 08:${String(Math.floor(i / 600) % 60).padStart(2, "0")}:00,000 ERROR [com.x.Y] (t-${i % 3}) Falha no item ${i}`);
      lines.push("\tat com.x.Y.run(Y.java:1)");
      if (i % 7 === 0) lines.push(`2026-07-09 08:00:00,000 ERROR [stderr] (t-${i % 3}) \tat com.x.Z.extra(Z.java:${i})`);
    }
    const file = Object.assign(new Blob([lines.join("\n")]), { name: "server.log" }) as unknown as File;
    const result = await analyzeLogFile(file);
    const [group] = result.summary.errorGroups;
    const all = result.occurrences?.[group.signature] ?? [];
    assert.equal(all.length, group.count, "uma linha por ocorrência, sem amostragem");
    assert.ok(result.keptErrorEvents.length < all.length, "o detalhe retido é só uma amostra");
    // Eventos retidos relidos do arquivo pelo índice: idênticos aos da análise.
    for (const e of result.keptErrorEvents.slice(0, 40)) {
      assert.deepEqual(await readEventAt(file, e.line, result.lineIndex), e);
    }
    // Uma ocorrência fora da amostra (no meio do arquivo) também abre, com o stack trace.
    const middle = all[Math.floor(all.length / 2)];
    assert.ok(!result.keptErrorEvents.some((e) => e.line === middle));
    const event = await readEventAt(file, middle, result.lineIndex);
    assert.equal(event?.line, middle);
    assert.match(event?.detail ?? "", /Y\.java/);
    // Linha que não começa um evento (continuação) devolve null.
    assert.equal(await readEventAt(file, middle + 1, result.lineIndex), null);
  });

  test("a análise do arquivo monta o índice", async () => {
    const lines = Array.from({ length: 25_000 }, (_, i) => `2026-07-09 08:00:00,000 INFO  [c] (t) evento ${i + 1}`);
    const file = Object.assign(new Blob([lines.join("\n")]), { name: "server.log" }) as unknown as File;
    const result = await analyzeLogFile(file);
    assert.equal(result.lineIndex?.offsets.length, 3); // linhas 1, 10.001 e 20.001
    const ctx = await readLineRange(file, 20_001, 20_001, undefined, result.lineIndex);
    assert.match(ctx.lines[0], /evento 20001$/);
  });
});
