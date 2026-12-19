/**
 * Regras puras da Visão geral: tendência das últimas 24 h de cada indicador (do mesmo nó que atendeu
 * a coleta, em cluster) e o texto da situação. Sem React, para os testes.
 */
import type { MonitoringAlert } from "./analysis";
import type { Severity } from "@/modules/support/known-issues";
import type { SeriesValue } from "./timeline";
import type { TrendPoint } from "./trend";

export const KPI_WINDOW_MS = 24 * 3_600_000;

export type Tone = "ok" | "warning" | "danger";

/** Mesma régua dos alertas: 80% atenção, 90% crítico. */
export const pctTone = (pct: number | null): Tone => (pct === null ? "ok" : pct >= 90 ? "danger" : pct >= 80 ? "warning" : "ok");

export type KpiTrend = {
  values: SeriesValue[];
  /** Última menos a primeira do período (null com menos de 2 coletas). */
  delta: number | null;
  /** Período coberto de fato (o histórico pode ser mais curto que 24 h). */
  spanMs: number;
};

/**
 * Tendência de um indicador nas últimas 24 h, terminando na coleta mais recente. Em cluster usa só
 * as coletas do nó informado: misturar nós faria a variação refletir a troca de nó, não o indicador.
 */
export function kpiTrend(points: TrendPoint[], get: (p: TrendPoint) => number | null, node: string | null): KpiTrend {
  const mine = node ? points.filter((p) => p.clusterNode === node) : points;
  if (mine.length === 0) return { values: [], delta: null, spanMs: 0 };
  const end = mine[mine.length - 1].at;
  const values: SeriesValue[] = [];
  for (const p of mine) {
    if (p.at < end - KPI_WINDOW_MS) continue;
    const v = get(p);
    if (v !== null && Number.isFinite(v)) values.push({ at: p.at, value: v });
  }
  if (values.length < 2) return { values, delta: null, spanMs: 0 };
  return { values, delta: values[values.length - 1].value - values[0].value, spanMs: values[values.length - 1].at - values[0].at };
}

/** "24 h", "6 h", "40 min". */
export function spanLabel(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (min < 60) return `${Math.max(1, min)} min`;
  return `${Math.round(min / 60)} h`;
}

const SEV_ORDER: Severity[] = ["alta", "media", "baixa"];
const SEV_LABEL: Record<Severity, string> = { alta: "alta", media: "média", baixa: "baixa" };

/** Subtítulo da situação: quantos pontos de atenção e de que gravidade (sem repetir o título de um alerta). */
export function statusSubtitle(alerts: MonitoringAlert[]): string {
  if (alerts.length === 0) return "Nenhum alerta pelas regras atuais.";
  const parts = SEV_ORDER.map((s) => ({ s, n: alerts.filter((a) => a.severity === s).length })).filter((x) => x.n > 0);
  const total = alerts.length;
  const head = total === 1 ? "1 ponto de atenção" : `${total} pontos de atenção`;
  if (parts.length === 1) return `${head} (${SEV_LABEL[parts[0].s]})`;
  return `${head}: ${parts.map((p) => `${p.n} ${SEV_LABEL[p.s]}`).join(", ")}`;
}

export type SummarySection = { title: string; body: string };

/**
 * Divide o resumo em Markdown em título ("# ..."), introdução e seções ("## ..."), para a visão
 * formatada mostrar cada seção num cartão. O Markdown copiado continua o mesmo.
 */
export function splitSummary(markdown: string): { title: string | null; intro: string; sections: SummarySection[] } {
  let title: string | null = null;
  const intro: string[] = [];
  const sections: SummarySection[] = [];
  for (const line of markdown.split("\n")) {
    const h1 = /^#\s+(.+)$/.exec(line);
    const h2 = /^##\s+(.+)$/.exec(line);
    if (h1 && title === null && sections.length === 0) title = h1[1].trim();
    else if (h2) sections.push({ title: h2[1].trim(), body: "" });
    else if (sections.length > 0) sections[sections.length - 1].body += `${line}\n`;
    else intro.push(line);
  }
  return {
    title,
    intro: intro.join("\n").trim(),
    sections: sections.map((s) => ({ title: s.title, body: s.body.trim() })).filter((s) => s.body.length > 0),
  };
}
