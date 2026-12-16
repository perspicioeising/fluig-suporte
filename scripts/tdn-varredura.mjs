/**
 * Gera o script de console para varrer o TDN atrás de páginas que ainda NÃO estão na base.
 *
 *   node --use-system-ca --env-file=.env scripts/tdn-varredura.mjs
 *
 * Lê as páginas já conhecidas (arquivos em documentos/ e fontes tdn-<pageId> no banco) e grava
 * documentos/tdn-varredura-console.js com essa lista embutida. Depois:
 *   1. Abra https://tdn.totvs.com/display/public/fluig no navegador (passe pela verificação normal).
 *   2. Abra o console (F12), cole o conteúdo do arquivo gerado e tecle Enter.
 *      MODO "listar": baixa tdn-paginas-novas.csv para revisão.
 *      MODO "baixar": baixa tdn-paginas-novas.zip com o HTML das páginas novas.
 *   3. Extraia o zip em documentos/ e rode: npm run ingest -- --source=tdn
 *
 * O TDN bloqueia acesso automatizado (Cloudflare): este script não acessa o TDN daqui e o script
 * de console não tenta contornar nada; ele roda no navegador do usuário, devagar, e para se o TDN
 * responder com desafio.
 */
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const DIR = "documentos";
const OUT = path.join(DIR, "tdn-varredura-console.js");

const known = new Set();
if (fs.existsSync(DIR)) {
  for (const f of fs.readdirSync(DIR)) {
    const byName = /\[(\d+)\]\.html$/i.exec(f);
    if (byName) known.add(byName[1]);
    if (f.toLowerCase().endsWith(".html")) {
      const head = fs.readFileSync(path.join(DIR, f), "utf8").slice(0, 200_000);
      const id = /name="ajs-page-id" content="(\d+)"/.exec(head)?.[1];
      if (id) known.add(id);
    }
  }
}
const fromFiles = known.size;

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (url && key) {
  const db = createClient(url, key, { auth: { persistSession: false } });
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("catalog_sources").select("slug,url").like("slug", "tdn-%").range(from, from + 999);
    if (error) throw new Error(`Falha ao ler catalog_sources: ${error.message}`);
    for (const s of data ?? []) {
      const m = /^tdn-(\d+)$/.exec(s.slug) ?? /pageId=(\d+)/.exec(s.url ?? "");
      if (m) known.add(m[1]);
    }
    if (!data || data.length < 1000) break;
  }
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("kb_documents").select("url").ilike("url", "%tdn.totvs.com%pageId=%").range(from, from + 999);
    if (error) throw new Error(`Falha ao ler kb_documents: ${error.message}`);
    for (const d of data ?? []) {
      const m = /pageId=(\d+)/.exec(d.url);
      if (m) known.add(m[1]);
    }
    if (!data || data.length < 1000) break;
  }
} else {
  console.warn("Sem NEXT_PUBLIC_SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY: usando só os arquivos de documentos/.");
}

const template = fs.readFileSync(new URL("./tdn-varredura-console.template.js", import.meta.url), "utf8");
const script = template.replace("/*__CONHECIDAS__*/[]", JSON.stringify([...known].sort()));
fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(OUT, script);
console.log(`${known.size} páginas conhecidas (${fromFiles} em ${DIR}/). Script gerado em ${OUT}.`);
