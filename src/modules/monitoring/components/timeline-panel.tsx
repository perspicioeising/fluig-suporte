"use client";

import { useMemo, useState } from "react";
import { ChartLine, Download, Info } from "lucide-react";
import { inlineFieldSm, inlineSelectSm } from "./field-styles";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import type { TrendResult } from "../history";
import {
  TIMELINE_METRICS,
  TIMELINE_RANGES,
  clusterNodes,
  filterByNode,
  formatMetric,
  pointsInRange,
  seriesStats,
  seriesValues,
  timelineCsv,
  timelineJson,
  type MetricDef,
  type TimelineRange,
} from "../timeline";
import type { TrendPoint } from "../trend";
import { TimelineChart, type ChartSeries } from "./timeline-chart";

const dateTime = (at: number) =>
  new Date(at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Amostra da legenda no mesmo estilo da linha do gráfico. */
function LegendSwatch({ s }: { s: ChartSeries }) {
  if (s.limit) return <span className="w-4 border-t border-dashed border-danger" aria-hidden />;
  if (s.secondary) return <span className="w-4 border-t border-dashed border-muted" aria-hidden />;
  return <span className={cn("h-0.5 w-4 rounded", s.alt ? "bg-brand" : "bg-accent")} aria-hidden />;
}

function MetricCard({ metric, points, from, to }: { metric: MetricDef; points: TrendPoint[]; from: number; to: number }) {
  const series: ChartSeries[] = metric.series.map((s) => ({
    key: s.key,
    label: s.label,
    secondary: s.secondary,
    alt: s.alt,
    limit: s.limit,
    values: seriesValues(points, s.get),
  }));
  const main = series.find((s) => !s.secondary && !s.alt && !s.limit) ?? series[0];
  const stats = seriesStats(main.values);
  // O maior valor entre as séries medidas (o pico da JVM costuma ser maior que o uso na coleta).
  // Linhas de limite ficam de fora: são referência, não medição.
  const peakAll = seriesStats(series.filter((s) => !s.limit).flatMap((s) => s.values));
  const legend = series.filter((s) => s.values.length > 0);
  const detailAt = (at: number) => {
    const p = metric.detail ? points.find((x) => x.at === at) : undefined;
    return p ? metric.detail!(p) : null;
  };
  const lastDetail = stats ? detailAt(stats.last.at) : null;

  return (
    <section className="space-y-2 rounded-xl bg-surface px-4 pb-3 pt-3.5 shadow-sm" aria-label={metric.title}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="flex min-w-0 items-center gap-1.5 text-sm font-semibold">
          <span className="truncate">{metric.title}</span>
          <span title={metric.hint} aria-label={metric.hint} role="img" className="inline-flex shrink-0 cursor-help">
            <Info className="size-3.5 text-muted/70" aria-hidden />
          </span>
        </h3>
        {stats && (
          <div className="shrink-0 text-right">
            <p className="text-lg font-semibold tabular-nums">{formatMetric(stats.last.value, metric.unit)}</p>
            {lastDetail && (
              <p className="text-[11px] text-muted tabular-nums" title={`Na coleta de ${dateTime(stats.last.at)}`}>
                {lastDetail}
              </p>
            )}
          </div>
        )}
      </div>
      {!stats ? (
        <p className="rounded-lg bg-surface-2/60 px-3 py-8 text-center text-xs text-muted">Sem dados no período.</p>
      ) : (
        <>
          <TimelineChart metric={metric} series={series} from={from} to={to} peak={peakAll?.peak ?? null} detailAt={metric.detail ? detailAt : undefined} />
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-muted tabular-nums">
            <p className="flex flex-wrap gap-x-3 gap-y-0.5">
              <span title={`Pico em ${dateTime(peakAll!.peak.at)}`}>
                Pico <span className="font-medium text-danger">{formatMetric(peakAll!.peak.value, metric.unit)}</span>{" "}
                <span className="text-[11px]">{dateTime(peakAll!.peak.at)}</span>
              </span>
              <span title={`${stats.count} coleta(s)`}>
                Média <span className="font-medium text-foreground">{formatMetric(stats.avg, metric.unit)}</span>
              </span>
              <span title={`Mínimo em ${dateTime(stats.min.at)}`}>
                Mín. <span className="font-medium text-foreground">{formatMetric(stats.min.value, metric.unit)}</span>
              </span>
            </p>
            {legend.length > 1 && (
              <p className="flex flex-wrap items-center gap-x-3 text-[11px]">
                {legend.map((s) => (
                  <span key={s.key} className="inline-flex items-center gap-1.5">
                    <LegendSwatch s={s} />
                    {s.label}
                  </span>
                ))}
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
}

const fileSafe = (s: string) => s.replace(/[^\w-]+/g, "_").replace(/^_+|_+$/g, "") || "ambiente";

function download(content: string, type: string, name: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

const secondaryBtn =
  "inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-surface-2 px-3 text-xs font-medium text-foreground transition active:scale-[0.98] hover:bg-border/70 disabled:pointer-events-none disabled:opacity-50";

/**
 * Linha do tempo do ambiente: um gráfico por indicador, com período de 6 h a 30 dias, pico (valor e
 * horário), média e mínimo. Em cluster, filtra por nó (sufixo do JSESSIONID de cada coleta).
 * Alimentada pelas coletas guardadas (agendada, de 15 min a 1 h, e as abertas na tela, no máximo
 * uma a cada 15 minutos). Exporta o período em CSV ou JSON.
 */
export function TimelinePanel({ trend, envName }: { trend: TrendResult | null; envName: string }) {
  const [range, setRange] = useState<TimelineRange>("24h");
  const [node, setNode] = useState<string | null>(null);
  const all = useMemo(() => (trend?.available ? trend.points : []), [trend]);
  const nodes = useMemo(() => clusterNodes(all), [all]);
  // Nó escolhido que sumiu do histórico (ex.: troca de ambiente) volta para "todos".
  const activeNode = node && nodes.includes(node) ? node : null;
  const points = useMemo(() => pointsInRange(filterByNode(all, activeNode), range), [all, activeNode, range]);
  // Indicador sem nenhum dado no histórico (ex.: migration nova, Fluig que não informa) não ocupa um
  // cartão vazio: só é citado no rodapé.
  const hasData = (m: MetricDef) => m.series.some((s) => !s.limit && all.some((p) => s.get(p) !== null));
  const shown = TIMELINE_METRICS.filter(hasData);
  const missing = TIMELINE_METRICS.filter((m) => !hasData(m));

  if (!trend) return null;
  if (!trend.available) {
    return <p className="rounded-xl bg-surface p-5 text-sm text-muted shadow-sm">{trend.reason}</p>;
  }

  const ranges: TabItem<TimelineRange>[] = TIMELINE_RANGES.map((r) => ({ id: r.id, label: r.label }));
  // Sem pontos no período cai no estado vazio abaixo; o eixo só é usado com 2+ coletas.
  const to = points.length ? points[points.length - 1].at : 0;
  const rangeMs = TIMELINE_RANGES.find((r) => r.id === range)!.ms;
  // O eixo cobre o período inteiro, para ficar claro quando o histórico ainda é curto.
  const from = to - rangeMs;
  const first = trend.points[0];
  const baseName = `linha-do-tempo-${fileSafe(envName)}${activeNode ? `-${fileSafe(activeNode)}` : ""}-${range}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Tabs label="Período da linha do tempo" items={ranges} value={range} onChange={setRange} variant="segment" />
        {/* Com um nó só (ou instância única) não há o que filtrar. */}
        {nodes.length > 1 && (
          <label className={inlineFieldSm}>
            <span>Nó</span>
            <select value={activeNode ?? ""} onChange={(e) => setNode(e.target.value || null)} className={inlineSelectSm}>
              <option value="">Todos ({nodes.length})</option>
              {nodes.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        )}
        <p className="text-xs text-muted tabular-nums" title={first ? `Histórico desde ${dateTime(first.at)}` : undefined}>
          {points.length} coleta(s)
        </p>
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            className={secondaryBtn}
            disabled={points.length === 0}
            title="Baixa as coletas do período em CSV (abre no Excel)"
            onClick={() => download(timelineCsv(points), "text/csv;charset=utf-8", `${baseName}.csv`)}
          >
            <Download className="size-3.5" aria-hidden />
            CSV
          </button>
          <button
            type="button"
            className={secondaryBtn}
            disabled={points.length === 0}
            title="Baixa as coletas do período em JSON"
            onClick={() =>
              download(
                timelineJson(points, { environment: envName, node: activeNode, range }),
                "application/json",
                `${baseName}.json`,
              )
            }
          >
            <Download className="size-3.5" aria-hidden />
            JSON
          </button>
        </div>
      </div>

      {points.length < 2 ? (
        <div className="rounded-xl bg-surface p-8 text-center shadow-sm">
          <ChartLine className="mx-auto size-6 text-muted" aria-hidden />
          <p className="mt-2 font-medium">Ainda há poucas coletas neste período</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">
            A coleta agendada roda no intervalo escolhido em Coleta agendada (de 15 minutos a 1 hora). Os gráficos se completam
            conforme os dados chegam; escolha um período maior para ver o histórico já guardado.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 @5xl/main:grid-cols-2">
          {shown.map((m) => (
            <MetricCard key={m.id} metric={m} points={points} from={from} to={to} />
          ))}
        </div>
      )}

      <p className="text-[11px] text-muted">
        Números agregados de cada coleta, guardados por 30 dias{first && <> (histórico desde {dateTime(first.at)})</>}. Passe o
        mouse no ícone ao lado do título para ver o que cada gráfico mede.
        {missing.length > 0 && <> Ainda sem dados: {missing.map((m) => m.title).join(", ")}.</>}
      </p>
    </div>
  );
}
