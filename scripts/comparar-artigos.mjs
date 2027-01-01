/**
 * Cruza as duas planilhas por ID Ticket e gera uma aba "Comparação de Artigos"
 * na planilha Fluig Hubble com:
 *   - Pergunta
 *   - URL do gabarito (Fluig Hubble col E)
 *   - URLs sugeridas pelo assistente (Preenchido v4 col E)
 *   - Resultado: ✅ Acertou | ⚠️ Parcial | ❌ Errou | — Sem gabarito
 *
 * Uso: node --use-system-ca scripts/comparar-artigos.mjs
 */

import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const { default: XLSX } = await import("xlsx");

const PATH_HUBBLE  = path.join(ROOT, "teste hubble", "Testes Funcionais - Assistente AI Suporte - Fluig Hubble.xlsx");
const PATH_PREV4   = path.join(ROOT, "teste hubble", "Testes Funcionais - Assistente AI Suporte - Preenchido v4.xlsx");

// ── Leitura ───────────────────────────────────────────────────────────────────

function readSheet(filePath, sheetIndex = 0) {
  const wb   = XLSX.readFile(filePath);
  const name = wb.SheetNames[sheetIndex];
  const ws   = wb.Sheets[name];
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1 });
  const hi   = rows.findIndex(r => Array.isArray(r) && r[0] === "ID Ticket");
  return { wb, ws, name, rows, hi };
}

const hubble = readSheet(PATH_HUBBLE);
const prev4  = readSheet(PATH_PREV4);

// ── Extrai URLs de uma célula (pode ter título + \n + urls ou só urls) ────────

function extractUrls(cell) {
  if (!cell) return [];
  return String(cell)
    .split("\n")
    .map(l => l.trim())
    .filter(l => l.startsWith("http"))
    .map(u => u.toLowerCase().replace(/\/+$/, ""));  // normaliza trailing slash e case
}

// ── Monta mapa id → dados de cada planilha ────────────────────────────────────

const gabaritoMap = new Map();   // id → { pergunta, categoria, urlGabarito, respostaGabarito }
for (const row of hubble.rows.slice(hubble.hi + 1)) {
  if (!row[0]) continue;
  const id = String(row[0]).trim();
  gabaritoMap.set(id, {
    pergunta:         String(row[2] ?? "").trim(),
    categoria:        String(row[1] ?? "").trim(),
    urlGabarito:      String(row[4] ?? "").trim(),
    respostaGabarito: String(row[5] ?? "").trim(),
  });
}

const iaMap = new Map();   // id → { urlsIA: string[], resposta: string }
for (const row of prev4.rows.slice(prev4.hi + 1)) {
  if (!row[0]) continue;
  const id = String(row[0]).trim();
  iaMap.set(id, {
    resposta: String(row[3] ?? "").trim(),
    urlsIA:   extractUrls(row[4]),
    urlsCelula: String(row[4] ?? "").trim(),
  });
}

// ── Comparação ────────────────────────────────────────────────────────────────

/**
 * Compara URL do gabarito com as URLs sugeridas pela IA.
 * Critério: match pelo artigo-id no path (última parte significativa da URL),
 * tolerando diferenças de codificação e trailing slashes.
 */
function articuloId(url) {
  try {
    const u = new URL(url);
    const parts = u.pathname.split("/").filter(Boolean);
    const last = decodeURIComponent(parts.at(-1) ?? "").toLowerCase();
    // Remove o ID numérico inicial (ex.: "56867205886099-fluig-..." → "fluig-...")
    return last.replace(/^\d+-/, "");
  } catch {
    return url.toLowerCase();
  }
}

/** Extrai palavras significativas do slug (remove stopwords e prefixos de categoria). */
function slugKeywords(url) {
  const id = articuloId(url);
  // Remove prefixos de categoria (ex.: "fluig-plataforma-con-", "fluig-plataforma-des-")
  const semPrefixo = id.replace(/^fluig-[\w]+-[\w]{2,4}-/, "").replace(/^fluig-/, "");
  // Divide, remove palavras curtas e stopwords
  const stops = new Set(["de", "do", "da", "dos", "das", "o", "a", "os", "as", "e", "em", "no", "na", "para", "como", "que", "com", "um", "uma", "ao", "ou"]);
  return semPrefixo.split(/[-\s]+/).filter(w => w.length > 3 && !stops.has(w));
}

/** Pontuação de similaridade entre duas listas de keywords (Jaccard). */
function similarity(kw1, kw2) {
  if (!kw1.length || !kw2.length) return 0;
  const s1 = new Set(kw1), s2 = new Set(kw2);
  const inter = [...s1].filter(w => s2.has(w)).length;
  const union = new Set([...s1, ...s2]).size;
  return inter / union;
}

function comparar(urlGabarito, urlsIA) {
  // URL do TDN com pageId numérico: não tem slug comparável — marca separado
  const isTDN = urlGabarito && /tdn\.totvs\.com.*viewpage\.action/i.test(urlGabarito);

  if (!urlGabarito) return { resultado: "— Sem gabarito", emoji: "—" };
  if (isTDN)        return { resultado: "— TDN (sem slug)", emoji: "—" };
  if (urlsIA.length === 0) return { resultado: "❌ Sem artigo", emoji: "❌" };

  const idGab = articuloId(urlGabarito);
  const kwGab = slugKeywords(urlGabarito);

  // 1. Match exato por URL normalizada
  const exato = urlsIA.some(u => u === urlGabarito.toLowerCase().replace(/\/+$/, ""));
  if (exato) return { resultado: "✅ Acertou", emoji: "✅" };

  // 2. Match por slug sem ID numérico (mesmo artigo, ID diferente)
  const porSlug = urlsIA.some(u => articuloId(u) === idGab);
  if (porSlug) return { resultado: "✅ Acertou", emoji: "✅" };

  // 3. Match por keywords do slug (Jaccard ≥ 0.5)
  const melhorSim = Math.max(...urlsIA.map(u => similarity(kwGab, slugKeywords(u))));
  if (melhorSim >= 0.5)  return { resultado: "✅ Acertou", emoji: "✅" };
  if (melhorSim >= 0.25) return { resultado: "⚠️ Próximo", emoji: "⚠️" };

  // 4. Mesmo domínio mas artigo diferente
  const dominioGab = urlGabarito.toLowerCase().split("/hc/")[0];
  if (urlsIA.some(u => u.startsWith(dominioGab))) return { resultado: "⚠️ Parcial", emoji: "⚠️" };

  return { resultado: "❌ Errou", emoji: "❌" };
}

// ── Monta linhas da aba de comparação ────────────────────────────────────────

const HEADERS_CMP = [
  "ID Ticket", "Categoria", "Pergunta",
  "URL Gabarito", "URLs Sugeridas pela IA",
  "Resultado", "Artigos IA (count)",
];

const linhas = [];
let acertos = 0, parciais = 0, erros = 0, semGabarito = 0, semIA = 0;

// Itera pelos IDs do gabarito (Fluig Hubble) — só tickets que existem nos dois
for (const [id, gab] of gabaritoMap) {
  const ia = iaMap.get(id);
  if (!ia) continue;   // ticket não foi processado pela IA (ex.: Transmite removido)

  const { resultado } = comparar(gab.urlGabarito, ia.urlsIA);

  if (resultado === "✅ Acertou") acertos++;
  else if (resultado.startsWith("⚠️")) parciais++;
  else if (resultado.startsWith("❌")) erros++;
  else semGabarito++; // "— Sem gabarito" e "— TDN (sem slug)"

  if (ia.urlsIA.length === 0 && gab.urlGabarito && !/tdn\.totvs\.com.*viewpage/i.test(gab.urlGabarito)) semIA++;

  linhas.push([
    id,
    gab.categoria,
    gab.pergunta,
    gab.urlGabarito,
    ia.urlsCelula,
    resultado,
    ia.urlsIA.length,
  ]);
}

const total = linhas.length;
const comparaveis = total - semGabarito;
const taxaAcerto = comparaveis > 0 ? Math.round(((acertos + parciais * 0.5) / comparaveis) * 100) : 0;

console.log(`\n=== RESULTADO ===`);
console.log(`Total cruzado:       ${total}`);
console.log(`✅ Acertou:          ${acertos} (${Math.round(acertos/comparaveis*100)}% dos comparáveis)`);
console.log(`⚠️  Parcial/Próximo:  ${parciais} (${Math.round(parciais/comparaveis*100)}%)`);
console.log(`❌ Errou/Sem artigo: ${erros} (${Math.round(erros/comparaveis*100)}%)`);
console.log(`— Não comparável:   ${semGabarito} (TDN sem slug ou sem gabarito)`);
console.log(`Taxa (acerto+½par):  ${taxaAcerto}% sobre ${comparaveis} comparáveis`);

// ── Estilo ────────────────────────────────────────────────────────────────────

const COR = {
  cabBg: "1A1A2E", cabFg: "FFFFFF",
  acertou: "D1FAE5", parcial: "FEF9C3", errou: "FEE2E2", semGab: "F1F5F9",
  par: "F8FAFC", impar: "FFFFFF",
};

function hStyle() {
  return {
    fill: { fgColor: { rgb: COR.cabBg } },
    font: { bold: true, color: { rgb: COR.cabFg }, sz: 10 },
    alignment: { horizontal: "center", vertical: "center", wrapText: true },
    border: { bottom: { style: "thin", color: { rgb: "CBD5E1" } }, right: { style: "thin", color: { rgb: "CBD5E1" } } },
  };
}

function rowStyle(resultado, even) {
  const bgMap = { "✅ Acertou": COR.acertou, "⚠️ Parcial": COR.parcial, "❌ Errou": COR.errou, "—": COR.semGab };
  const bg = bgMap[resultado] ?? (even ? COR.par : COR.impar);
  return {
    fill: { fgColor: { rgb: bg } },
    font: { sz: 9 },
    alignment: { vertical: "top", wrapText: true },
    border: { bottom: { style: "hair", color: { rgb: "CBD5E1" } }, right: { style: "hair", color: { rgb: "CBD5E1" } } },
  };
}

// ── Monta worksheet de comparação ─────────────────────────────────────────────

const newWs = {};

function sc(r, c, v, s = {}) {
  const ref = XLSX.utils.encode_cell({ r, c });
  newWs[ref] = { v, t: typeof v === "number" ? "n" : "s", ...(Object.keys(s).length ? { s } : {}) };
}

// Linha 0 — painel de resumo
const resumo = [
  ["TOTAL", total], ["✅ ACERTOU", acertos], ["⚠️ PARCIAL", parciais],
  ["❌ ERROU", erros], ["N/A (TDN/s.gab.)", semGabarito], [`TAXA ${taxaAcerto}%`, `${comparaveis} comp.`],
];
resumo.forEach(([label, val], i) => {
  sc(0, i * 2,     label, { fill: { fgColor: { rgb: "1A1A2E" } }, font: { bold: true, color: { rgb: "FFFFFF" }, sz: 9 }, alignment: { horizontal: "center" } });
  sc(0, i * 2 + 1, val,   { fill: { fgColor: { rgb: "0F3460" } }, font: { bold: true, color: { rgb: "E94560" }, sz: 13 }, alignment: { horizontal: "center" } });
});

// Linha 1 — cabeçalho
HEADERS_CMP.forEach((h, c) => sc(1, c, h, hStyle()));

// Linhas de dados
linhas.forEach((row, idx) => {
  const r   = idx + 2;
  const res = row[5];
  row.forEach((val, c) => sc(r, c, val, { ...rowStyle(res, idx % 2 === 0), alignment: { vertical: "top", wrapText: [2, 3, 4].includes(c), horizontal: c === 6 ? "center" : "left" } }));
});

// Range, colunas, freeze e filtro
const lastRow = linhas.length + 1;
newWs["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: lastRow, c: HEADERS_CMP.length - 1 } });
newWs["!cols"] = [
  { wch: 12 }, { wch: 28 }, { wch: 55 }, { wch: 55 }, { wch: 55 }, { wch: 14 }, { wch: 10 },
];
newWs["!rows"] = [{ hpt: 32 }, { hpt: 30 }, ...Array(linhas.length).fill({ hpt: 55 })];
newWs["!freeze"]     = { xSplit: 0, ySplit: 2, topLeftCell: "A3" };
newWs["!autofilter"] = { ref: "A1:G1" };
newWs["!merges"] = resumo.map((_, i) => ({ s: { r: 0, c: i * 2 }, e: { r: 0, c: i * 2 } })); // sem merge no resumo

// ── Adiciona aba na planilha Fluig Hubble e salva ────────────────────────────────────

const wb = XLSX.readFile(PATH_HUBBLE);
const ABA = "Comparação de Artigos";
if (wb.SheetNames.includes(ABA)) {
  wb.SheetNames.splice(wb.SheetNames.indexOf(ABA), 1);
  delete wb.Sheets[ABA];
}
wb.SheetNames.push(ABA);
wb.Sheets[ABA] = newWs;

XLSX.writeFile(wb, PATH_HUBBLE, { cellStyles: true });
console.log(`\nAba "${ABA}" salva em:\n${PATH_HUBBLE}`);
