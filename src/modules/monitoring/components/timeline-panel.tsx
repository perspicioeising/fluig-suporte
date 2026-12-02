"use client";

import { useMemo, useState } from "react";
import { ChartLine, Clock, Download, Server } from "lucide-react";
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

  return (
    <section className="space-y-3 rounded-xl bg-surface p-4 shadow-sm" aria-label={metric.title}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">{metric.title}</h3>
          <p className="mt-0.5 text-xs text-muted">{metric.hint}</p>
        </div>
        {stats && <p className="text-lg font-semibold tabular-nums">{formatMetric(stats.last.value, metric.unit)}</p>}
      </div>
      {!stats ? (
        <p className="rounded-lg bg-surface-2 px-3 py-6 text-center text-xs text-muted">
          Sem dados deste indicador no período. Ele passa a aparecer a partir das próximas coletas.
        </p>
      ) : (
        <>
          <TimelineChart metric={metric} series={series} from={from} to={to} peak={peakAll?.peak ?? null} />
          <dl className="grid grid-cols-3 gap-2 text-xs">
            <div className="rounded-lg bg-surface-2 px-2.5 py-1.5">
              <dt className="text-muted">Pico</dt>
              <dd className="font-semibold tabular-nums text-danger">{formatMetric(peakAll!.peak.value, metric.unit)}</dd>
              <dd className="text-[11px] text-muted tabular-nums">{dateTime(peakAll!.peak.at)}</dd>
            </div>
            <div className="rounded-lg bg-surface-2 px-2.5 py-1.5">
              <dt className="text-muted">Média</dt>
              <dd className="font-semibold tabular-nums">{formatMetric(stats.avg, metric.unit)}</dd>
              <dd className="text-[11px] text-muted">{stats.count} coleta(s)</dd>
            </div>
            <div className="rounded-lg bg-surface-2 px-2.5 py-1.5">
              <dt className="text-muted">Mínimo</dt>
              <dd className="font-semibold tabular-nums">{formatMetric(stats.min.value, metric.unit)}</dd>
              <dd className="text-[11px] text-muted tabular-nums">{dateTime(stats.min.at)}</dd>
            </div>
          </dl>
          {legend.length > 1 && (
            <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted">
              {legend.map((s) => (
                <span key={s.key} className="inline-flex items-center gap-1.5">
                  <LegendSwatch s={s} />
                  {s.label}
                </span>
              ))}
            </p>
          )}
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
        {nodes.length > 0 && (
          <label className="inline-flex items-center gap-2 text-xs text-muted">
            <Server className="size-3.5" aria-hidden />
            <span>Nó do cluster</span>
            <select
              value={activeNode ?? ""}
              onChange={(e) => setNode(e.target.value || null)}
              className="h-8 rounded-lg bg-surface-2 px-2 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <option value="">Todos ({nodes.length})</option>
              {nodes.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        )}
        <p className="flex items-center gap-1.5 text-xs text-muted">
          <Clock className="size-3.5" aria-hidden />
          {points.length} coleta(s) no período
          {first && <> · histórico desde {dateTime(first.at)}</>}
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
          {TIMELINE_METRICS.map((m) => (
            <MetricCard key={m.id} metric={m} points={points} from={from} to={to} />
          ))}
        </div>
      )}

      <p className="text-[11px] text-muted">
        Guardamos só números agregados de cada coleta, por até 30 dias. Os valores são os do momento da coleta; o
        &quot;pico da JVM&quot; vem do próprio Fluig e cobre também o intervalo entre coletas. Em cluster, cada coleta
        mostra o nó que a atendeu; filtre por nó para ver a memória de cada servidor separadamente.
      </p>
    </div>
  );
}
