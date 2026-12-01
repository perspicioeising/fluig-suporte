"use client";

import { useMemo, useState } from "react";
import { ChartLine, Clock } from "lucide-react";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import type { TrendResult } from "../history";
import {
  TIMELINE_METRICS,
  TIMELINE_RANGES,
  formatMetric,
  pointsInRange,
  seriesStats,
  seriesValues,
  type MetricDef,
  type TimelineRange,
} from "../timeline";
import type { TrendPoint } from "../trend";
import { TimelineChart } from "./timeline-chart";

const dateTime = (at: number) =>
  new Date(at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

function MetricCard({ metric, points, from, to }: { metric: MetricDef; points: TrendPoint[]; from: number; to: number }) {
  const series = metric.series.map((s) => ({ key: s.key, label: s.label, secondary: s.secondary, values: seriesValues(points, s.get) }));
  const main = series.find((s) => !s.secondary) ?? series[0];
  const stats = seriesStats(main.values);
  // O maior valor entre as séries (o pico da JVM costuma ser maior que o uso na coleta).
  const peakAll = seriesStats(series.flatMap((s) => s.values));
  const secondary = series.find((s) => s.secondary && s.values.length > 0);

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
          {secondary && (
            <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0.5 w-4 rounded bg-accent" aria-hidden />
                {main.label}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 border-t border-dashed border-muted" aria-hidden />
                {secondary.label}
              </span>
            </p>
          )}
        </>
      )}
    </section>
  );
}

/**
 * Linha do tempo do ambiente: um gráfico por indicador, com período de 24 h, 7 ou 30 dias, pico
 * (valor e horário), média e mínimo. Alimentada pelas coletas guardadas (agendada de hora em hora
 * e as abertas na tela, no máximo uma a cada 15 minutos).
 */
export function TimelinePanel({ trend }: { trend: TrendResult | null }) {
  const [range, setRange] = useState<TimelineRange>("24h");
  const points = useMemo(() => (trend?.available ? pointsInRange(trend.points, range) : []), [trend, range]);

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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Tabs label="Período da linha do tempo" items={ranges} value={range} onChange={setRange} variant="segment" />
        <p className="flex items-center gap-1.5 text-xs text-muted">
          <Clock className="size-3.5" aria-hidden />
          {points.length} coleta(s) no período
          {first && <> · histórico desde {dateTime(first.at)}</>}
        </p>
      </div>

      {points.length < 2 ? (
        <div className="rounded-xl bg-surface p-8 text-center shadow-sm">
          <ChartLine className="mx-auto size-6 text-muted" aria-hidden />
          <p className="mt-2 font-medium">Ainda há poucas coletas neste período</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">
            A coleta agendada roda de hora em hora para todos os ambientes Basic ativos. Os gráficos se completam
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
        &quot;pico da JVM&quot; vem do próprio Fluig e cobre também o intervalo entre coletas.
      </p>
    </div>
  );
}
