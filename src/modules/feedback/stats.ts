import { REASONS, SURFACES, type Reason, type Surface } from "./schemas";

export type StatRow = { surface: Surface; rating: number; reason: Reason | null };

export type SurfaceStats = { surface: Surface; total: number; good: number; bad: number; goodPct: number | null };

/** Totais por tela (com % de boas) e motivos das ruins, do mais comum ao menos comum. */
export function summarize(rows: StatRow[]): { bySurface: SurfaceStats[]; reasons: { reason: Reason; count: number }[]; total: number; bad: number } {
  const bySurface = SURFACES.map((surface) => {
    const mine = rows.filter((r) => r.surface === surface);
    const good = mine.filter((r) => r.rating > 0).length;
    const bad = mine.length - good;
    return { surface, total: mine.length, good, bad, goodPct: mine.length ? (good / mine.length) * 100 : null };
  });
  const reasons = REASONS.map((reason) => ({ reason, count: rows.filter((r) => r.rating < 0 && r.reason === reason).length }))
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count);
  return { bySurface, reasons, total: rows.length, bad: rows.filter((r) => r.rating < 0).length };
}

/** CSV dos casos de teste (";" e BOM, para o Excel em pt-BR), no formato para levar à planilha de homologação. */
export function testCasesCsv(rows: { question: string | null; review_note: string | null; sources: { title?: string; url?: string }[]; answer: string | null }[]): string {
  const cell = (v: string | null | undefined) => {
    const s = (v ?? "").replace(/\r?\n/g, " ").trim();
    return /[";]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = ["pergunta;resposta_esperada_ou_observacao;fontes_da_resposta_avaliada;resposta_avaliada"];
  for (const r of rows) {
    const sources = (r.sources ?? []).map((s) => s.url || s.title).filter(Boolean).join(" | ");
    lines.push([cell(r.question), cell(r.review_note), cell(sources), cell(r.answer?.slice(0, 2000))].join(";"));
  }
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
