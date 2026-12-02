import { test } from "node:test";
import assert from "node:assert/strict";
import { Unzip, UnzipInflate, zipSync, strToU8, strFromU8 } from "fflate";
import { isLogEntry } from "../src/modules/support/server-log-client";

test("log do servidor: reconhece o arquivo de log dentro do zip", () => {
  assert.equal(isLogEntry("server.log"), true);
  assert.equal(isLogEntry("logs/server.log"), true);
  assert.equal(isLogEntry("server.log.2026-12-01"), true);
  assert.equal(isLogEntry("boot.txt"), true);
  assert.equal(isLogEntry("META-INF/MANIFEST.MF"), false);
  assert.equal(isLogEntry("imagem.png"), false);
});

test("log do servidor: descompacta em pedaços (streaming), como no navegador", () => {
  const text = Array.from({ length: 5000 }, (_, i) => `2026-12-01 10:00:00,000 INFO  [x] (t) linha ${i}`).join("\n");
  const zip = zipSync({ "server.log": strToU8(text) }, { level: 6 });
  const out: Uint8Array[] = [];
  const unzip = new Unzip();
  unzip.register(UnzipInflate);
  unzip.onfile = (f) => {
    if (!isLogEntry(f.name)) return;
    f.ondata = (err, data) => {
      assert.equal(err, null);
      out.push(data);
    };
    f.start();
  };
  // Pedaços pequenos, como chegam pela rede.
  for (let i = 0; i < zip.length; i += 1024) unzip.push(zip.subarray(i, i + 1024));
  unzip.push(new Uint8Array(0), true);
  const total = out.reduce((n, c) => n + c.length, 0);
  const merged = new Uint8Array(total);
  let off = 0;
  for (const c of out) {
    merged.set(c, off);
    off += c.length;
  }
  assert.equal(strFromU8(merged), text);
});
