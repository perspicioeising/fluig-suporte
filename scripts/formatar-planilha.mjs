/**
 * Formata a planilha de acurácia:
 * - Remove linhas do TOTVS Transmite
 * - Restaura cabeçalho correto
 * - Aplica larguras de coluna, quebra de texto, freeze, cores e filtro automático
 * - Atualiza contadores do painel de resumo
 *
 * Uso: node --use-system-ca scripts/formatar-planilha.mjs
 */

import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT      = path.resolve(__dirname, "..");
const XLSX_PATH = path.join(ROOT, "teste hubble", "Testes Funcionais - Assistente AI Suporte - Preenchido v4.xlsx");

const { default: XLSX } = await import("xlsx");

// ── Lê planilha ───────────────────────────────────────────────────────────────

const wb = XLSX.readFile(XLSX_PATH);
const sheetName = wb.SheetNames[0];
const ws = wb.Sheets[sheetName];
const all = XLSX.utils.sheet_to_json(ws, { header: 1 });

const HEADER_ROW = 5; // linha 0-based onde está o cabeçalho da tabela
const DATA_START = HEADER_ROW + 1;

// ── Separa linhas de dados e remove TOTVS Transmite ──────────────────────────

const REMOVER = /totvs transmite/i;

const dataRows = all
  .slice(DATA_START)
  .filter(r => Array.isArray(r) && r[2] && String(r[2]).trim())   // só linhas com pergunta
  .filter(r => !REMOVER.test(String(r[1] ?? "")));                 // remove Transmite

const removidos = all.slice(DATA_START)
  .filter(r => Array.isArray(r) && r[2] && String(r[2]).trim())
  .filter(r => REMOVER.test(String(r[1] ?? ""))).length;

console.log(`Linhas removidas (TOTVS Transmite): ${removidos}`);
console.log(`Linhas restantes: ${dataRows.length}`);

// ── Reconta métricas para o painel ───────────────────────────────────────────

const total       = dataRows.length;
const respondidas = dataRows.filter(r => r[3] && !String(r[3]).startsWith("[ERRO")).length;
// Acurácia: coluna G (índice 6) — conta só as preenchidas pelo avaliador
const acuracia = 0; // reset: será preenchido manualmente pelo avaliador
const docCorreta = 0;
const precisamAjuste = 0;

// ── Monta cabeçalho correto da tabela ────────────────────────────────────────

const HEADERS = [
  "ID Ticket",
  "Categoria / Módulo",
  "Pergunta do Cliente (Ticket)",
  "Resposta do Assistente IA",
  "Link / Doc Enviada",
  "Resposta Esperada (Gabarito)",
  "Acurácia Resposta",
  "Doc Adequada?",
  "Diagnóstico / Causa Raiz",
  "Avaliador",
  "Origem (aba Jira)",
];

// ── Cores ─────────────────────────────────────────────────────────────────────

const COR = {
  tituloBg:   "1A1A2E",   // azul escuro
  tituloFg:   "FFFFFF",
  cabecalhoBg:"16213E",   // azul médio
  cabecalhoFg:"FFFFFF",
  painelBg:   "0F3460",   // azul painel
  painelFg:   "E94560",   // vermelho destaque
  linhaParBg: "F0F4FF",   // azul muito claro
  linhaImparBg:"FFFFFF",
  bordaCor:   "CBD5E1",
};

function cell(v, style = {}) {
  const base = { v, t: typeof v === "number" ? "n" : "s" };
  if (Object.keys(style).length) base.s = style;
  return base;
}

function headerStyle(bg = COR.cabecalhoBg, fg = COR.cabecalhoFg) {
  return {
    fill: { fgColor: { rgb: bg } },
    font: { bold: true, color: { rgb: fg }, sz: 10 },
    alignment: { horizontal: "center", vertical: "center", wrapText: true },
    border: {
      top:    { style: "thin", color: { rgb: COR.bordaCor } },
      bottom: { style: "thin", color: { rgb: COR.bordaCor } },
      left:   { style: "thin", color: { rgb: COR.bordaCor } },
      right:  { style: "thin", color: { rgb: COR.bordaCor } },
    },
  };
}

function dataStyle(even, colIdx) {
  const bg = even ? COR.linhaParBg : COR.linhaImparBg;
  const wrap = [2, 3, 4, 5, 8].includes(colIdx); // colunas com texto longo
  return {
    fill: { fgColor: { rgb: bg } },
    font: { sz: 9 },
    alignment: { vertical: "top", wrapText: wrap, horizontal: colIdx === 0 ? "center" : "left" },
    border: {
      bottom: { style: "hair", color: { rgb: COR.bordaCor } },
      right:  { style: "hair", color: { rgb: COR.bordaCor } },
    },
  };
}

// ── Monta nova worksheet ──────────────────────────────────────────────────────

const newWs = {};

function setCell(r, c, value, style = {}) {
  const ref = XLSX.utils.encode_cell({ r, c });
  const t   = typeof value === "number" ? "n" : "s";
  newWs[ref] = { v: value, t, ...(Object.keys(style).length ? { s: style } : {}) };
}

// Linha 0 — título principal
setCell(0, 0, "🏆 Homologação & Testes de Acurácia — Assistente IA Suporte", {
  fill: { fgColor: { rgb: COR.tituloBg } },
  font: { bold: true, color: { rgb: COR.tituloFg }, sz: 14 },
  alignment: { horizontal: "left", vertical: "center" },
});

// Linha 1 — subtítulo
setCell(1, 0, "Painel de validação de tickets reais: monitoramento de acurácia das respostas do bot e assertividade da documentação técnica.", {
  font: { italic: true, color: { rgb: "64748B" }, sz: 10 },
  alignment: { horizontal: "left", vertical: "center" },
});

// Linha 2 — rótulos do painel de métricas
const metricas = ["TOTAL DE TICKETS", "", "RESPONDIDAS", "", "ACURÁCIA", "", "DOC CORRETA", "", "PRECISAM AJUSTE"];
metricas.forEach((m, c) => {
  if (!m) return;
  setCell(2, c + 1, m, {
    fill: { fgColor: { rgb: COR.painelBg } },
    font: { bold: true, color: { rgb: COR.tituloFg }, sz: 9 },
    alignment: { horizontal: "center", vertical: "center" },
  });
});

// Linha 3 — valores do painel
[[1, total], [3, respondidas], [5, acuracia], [7, docCorreta], [9, precisamAjuste]].forEach(([c, v]) => {
  setCell(3, c, v, {
    fill: { fgColor: { rgb: COR.painelFg } },
    font: { bold: true, color: { rgb: COR.tituloFg }, sz: 14 },
    alignment: { horizontal: "center", vertical: "center" },
  });
});

// Linha 4 — espaçamento
setCell(4, 0, "", {});

// Linha 5 — cabeçalho da tabela
HEADERS.forEach((h, c) => setCell(5, c, h, headerStyle()));

// Linhas de dados (a partir da linha 6)
dataRows.forEach((row, idx) => {
  const r    = DATA_START + idx;
  const even = idx % 2 === 0;
  HEADERS.forEach((_, c) => {
    const val = row[c] !== undefined && row[c] !== null ? row[c] : "";
    setCell(r, c, String(val), dataStyle(even, c));
  });
});

// ── Range e propriedades da sheet ─────────────────────────────────────────────

const lastRow = DATA_START + dataRows.length - 1;
const lastCol = HEADERS.length - 1;
newWs["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: lastRow, c: lastCol } });

// Larguras das colunas (wch = chars)
newWs["!cols"] = [
  { wch: 12  },  // A — ID Ticket
  { wch: 28  },  // B — Categoria
  { wch: 55  },  // C — Pergunta
  { wch: 70  },  // D — Resposta IA
  { wch: 45  },  // E — Links
  { wch: 50  },  // F — Gabarito
  { wch: 14  },  // G — Acurácia
  { wch: 14  },  // H — Doc Adequada
  { wch: 40  },  // I — Diagnóstico
  { wch: 16  },  // J — Avaliador
  { wch: 22  },  // K — Origem
];

// Alturas das linhas
const rowHeights = { 0: { hpt: 36 }, 1: { hpt: 24 }, 2: { hpt: 20 }, 3: { hpt: 36 }, 4: { hpt: 8 }, 5: { hpt: 36 } };
newWs["!rows"] = Array.from({ length: lastRow + 1 }, (_, i) => rowHeights[i] ?? { hpt: 60 });

// Freeze: congela as 6 primeiras linhas (título + painel + cabeçalho) e coluna A
newWs["!freeze"] = { xSplit: 1, ySplit: 6, topLeftCell: "B7" };

// Filtro automático no cabeçalho
newWs["!autofilter"] = { ref: `A5:K5` };

// Merges: título (A1), subtítulo (A2) e rótulos do painel
newWs["!merges"] = [
  { s: { r: 0, c: 0 }, e: { r: 0, c: 10 } },  // título
  { s: { r: 1, c: 0 }, e: { r: 1, c: 10 } },  // subtítulo
  { s: { r: 4, c: 0 }, e: { r: 4, c: 10 } },  // espaço
  // pares de coluna para cada métrica (rótulo + espaço)
  { s: { r: 2, c: 1 }, e: { r: 2, c: 2 } },
  { s: { r: 2, c: 3 }, e: { r: 2, c: 4 } },
  { s: { r: 2, c: 5 }, e: { r: 2, c: 6 } },
  { s: { r: 2, c: 7 }, e: { r: 2, c: 8 } },
  { s: { r: 2, c: 9 }, e: { r: 2, c: 10 } },
  { s: { r: 3, c: 1 }, e: { r: 3, c: 2 } },
  { s: { r: 3, c: 3 }, e: { r: 3, c: 4 } },
  { s: { r: 3, c: 5 }, e: { r: 3, c: 6 } },
  { s: { r: 3, c: 7 }, e: { r: 3, c: 8 } },
  { s: { r: 3, c: 9 }, e: { r: 3, c: 10 } },
];

// ── Salva ─────────────────────────────────────────────────────────────────────

wb.Sheets[sheetName] = newWs;
XLSX.writeFile(wb, XLSX_PATH, { cellStyles: true });

console.log(`\nPlanilha salva: ${XLSX_PATH}`);
console.log(`Total: ${total} tickets | Respondidas: ${respondidas} | Transmite removido: ${removidos}`);
