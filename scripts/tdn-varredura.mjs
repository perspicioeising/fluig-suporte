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
 * Filtro por versão: com --csv=<tdn-paginas-novas.csv> [--de=1.6] [--ate=2.0], o modo "baixar" fica
 * restrito às páginas sem versão no título ou com versão no intervalo (as demais vão para
 * documentos/tdn-paginas-excluidas-por-versao.csv, para conferência).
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
/** Títulos conhecidos: a lista alfabética do TDN não traz o pageId, então também comparamos pelo título. */
const titles = new Set();
const cleanTitle = (t) => t.replace(/\s*-\s*TOTVS Fluig\s*-\s*TDN\s*$/i, "").replace(/\s*\(introdução\)\s*$/i, "").trim();
if (fs.existsSync(DIR)) {
  for (const f of fs.readdirSync(DIR)) {
    const byName = /\[(\d+)\]\.html$/i.exec(f);
    if (byName) known.add(byName[1]);
    if (f.toLowerCase().endsWith(".html")) {
      const head = fs.readFileSync(path.join(DIR, f), "utf8").slice(0, 200_000);
      const id = /name="ajs-page-id" content="(\d+)"/.exec(head)?.[1];
      if (id) known.add(id);
      const title = /<title>([^<]*)<\/title>/i.exec(head)?.[1];
      if (title) titles.add(cleanTitle(title.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'")));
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
    const { data, error } = await db.from("kb_documents").select("url,title").ilike("url", "%tdn.totvs.com%").range(from, from + 999);
    if (error) throw new Error(`Falha ao ler kb_documents: ${error.message}`);
    for (const d of data ?? []) {
      const m = /pageId=(\d+)/.exec(d.url);
      if (m) known.add(m[1]);
      if (d.title) titles.add(cleanTitle(d.title));
    }
    if (!data || data.length < 1000) break;
  }
} else {
  console.warn("Sem NEXT_PUBLIC_SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY: usando só os arquivos de documentos/.");
}

/* ---------------- filtro por versão (opcional): --csv=<tdn-paginas-novas.csv> --de=1.6 --ate=2.0 ---------------- */
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const csvPath = arg("csv");
let somente = [];
if (csvPath) {
  const minor = (v) => v.split(".").slice(0, 2).map(Number);
  const cmp = (a, b) => a[0] - b[0] || a[1] - b[1];
  const de = minor(arg("de") ?? "1.6");
  const ate = minor(arg("ate") ?? "2.0");
  const parse = (line) => {
    const cells = [];
    let cur = "";
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (quoted) {
        if (c === '"' && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else if (c === '"') quoted = false;
        else cur += c;
      } else if (c === '"') quoted = true;
      else if (c === ";") {
        cells.push(cur);
        cur = "";
      } else cur += c;
    }
    cells.push(cur);
    return cells;
  };
  const rows = fs.readFileSync(csvPath, "utf8").replace(/^\ufeff/, "").split(/\r?\n/).slice(1).filter(Boolean).map(parse);
  const keep = [];
  const drop = [];
  for (const row of rows) {
    const [id, title] = row;
    // Versões citadas no título (1.6, 1.6.4, 2.0...). Sem versão: vale para qualquer uma, fica.
    // Números de outras tecnologias ("TLS 1.2", "jQuery 1.9", "OAuth 2.0") não são versão do Fluig.
    const OTHER = /(?:TLS|SSL|HTTPS?|Java|JDK|JRE|OAuth|SAML|jQuery|Bootstrap|Angular|BIRT|Lucene|Solr|MySQL|Oracle|SQL Server|Postgre\w*|Windows|Android|iOS|ECM|ESB|Identity|LMS|Struts|Log4j|Rhino|Chart\.js|FLUIG\.chart|Style Guide)\s*v?\s*$/i;
    const versions = [...title.matchAll(/(?<![\d.])([12])\.(\d{1,2})(?:\.\d{1,3})?(?![\d.]*\d)/g)]
      .filter((m) => !OTHER.test(title.slice(Math.max(0, m.index - 20), m.index)))
      .map((m) => [Number(m[1]), Number(m[2])]);
    const inRange = versions.length === 0 || versions.some((v) => cmp(v, de) >= 0 && cmp(v, ate) <= 0);
    (inRange ? keep : drop).push(row);
    if (inRange) somente.push(id || title);
  }
  const csvCell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const dropPath = path.join(DIR, "tdn-paginas-excluidas-por-versao.csv");
  fs.writeFileSync(dropPath, "\ufeff" + ["pageId;titulo;caminho;url;origem", ...drop.map((r) => r.map(csvCell).join(";"))].join("\r\n"));
  console.log(`Filtro de versão ${de.join(".")} a ${ate.join(".")}: ${keep.length} páginas ficam, ${drop.length} saem (lista em ${dropPath}).`);
  somente = [...new Set(somente)];
}

const template = fs.readFileSync(new URL("./tdn-varredura-console.template.js", import.meta.url), "utf8");
const script = template
  .replace("/*__CONHECIDAS__*/[]", JSON.stringify([...known].sort()))
  .replace("/*__TITULOS__*/[]", JSON.stringify([...titles].filter(Boolean).sort()))
  .replace("/*__SOMENTE__*/[]", JSON.stringify(somente));
fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(OUT, script);
console.log(
  `${known.size} páginas conhecidas (${fromFiles} em ${DIR}/), ${titles.size} títulos${somente.length ? `, SOMENTE com ${somente.length} páginas` : ""}. Script gerado em ${OUT}.`,
);
