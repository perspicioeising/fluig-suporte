"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { formatMetric, splitOnGaps, yDomain, type MetricDef, type SeriesValue } from "../timeline";

const W = 640;
const H = 150;
const PAD = { top: 12, right: 12, bottom: 22, left: 52 };
const IW = W - PAD.left - PAD.right;
const IH = H - PAD.top - PAD.bottom;

const dateTime = (at: number) =>
  new Date(at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export type ChartSeries = { key: string; label: string; secondary?: boolean; alt?: boolean; limit?: boolean; values: SeriesValue[] };

/** Cor e traço de cada tipo de série (principal, alternativa, pico tracejado, limite). */
function strokeOf(s: ChartSeries) {
  if (s.limit) return { line: "stroke-danger/70", dot: "fill-danger", width: 1.25, dash: "6 4" };
  if (s.secondary) return { line: "stroke-muted", dot: "fill-muted", width: 1.25, dash: "4 3" };
  if (s.alt) return { line: "stroke-brand", dot: "fill-brand", width: 1.5, dash: undefined };
  return { line: "stroke-accent", dot: "fill-accent", width: 1.75, dash: undefined };
}
const isMain = (s: ChartSeries) => !s.secondary && !s.alt && !s.limit;

/**
 * Gráfico de linha do tempo (estilo Grafana): eixo de horário, linhas de referência, marcador do
 * pico e leitura do valor ao passar o mouse (ou com as setas do teclado). SVG puro, escala pelo
 * container. Lacunas de coleta quebram a linha.
 */
export function TimelineChart({
  metric,
  series,
  from,
  to,
  peak,
  detailAt,
}: {
  metric: MetricDef;
  series: ChartSeries[];
  from: number;
  to: number;
  /** Pico da série principal, marcado no gráfico. */
  peak: SeriesValue | null;
  /** Valores absolutos da coleta, mostrados no balão (ex.: "12,1 GB de 16 GB"). */
  detailAt?: (at: number) => string | null;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const all = series.flatMap((s) => s.values.map((v) => v.value));
  const thresholds = metric.thresholds ?? [];
  const [y0, y1] = yDomain(all, metric.unit, thresholds.map((t) => t.value));
  const span = Math.max(1, to - from);
  const x = (at: number) => PAD.left + ((at - from) / span) * IW;
  const y = (v: number) => PAD.top + IH - ((v - y0) / (y1 - y0 || 1)) * IH;

  // Horários de referência: todas as coletas da série principal (para o cursor "grudar" nelas).
  const main = series.find(isMain) ?? series[0];
  const stops = main?.values ?? [];
  const active = hover !== null ? stops[hover] : null;

  const ticksY = [y0, (y0 + y1) / 2, y1];
  const ticksX = [from, from + span / 2, to];

  function nearest(clientX: number, rect: DOMRect) {
    if (stops.length === 0) return null;
    const at = from + ((clientX - rect.left) / rect.width * W - PAD.left) / IW * span;
    let best = 0;
    for (let i = 1; i < stops.length; i++) if (Math.abs(stops[i].at - at) < Math.abs(stops[best].at - at)) best = i;
    return best;
  }

  const valueAt = (s: ChartSeries, at: number) => s.values.find((v) => v.at === at)?.value;

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full touch-none select-none outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-md"
        role="img"
        aria-label={`${metric.title}: gráfico da linha do tempo`}
        tabIndex={0}
        onMouseMove={(e) => setHover(nearest(e.clientX, e.currentTarget.getBoundingClientRect()))}
        onMouseLeave={() => setHover(null)}
        onBlur={() => setHover(null)}
        onKeyDown={(e) => {
          if (stops.length === 0) return;
          if (e.key === "ArrowLeft") setHover((h) => Math.max(0, (h ?? stops.length) - 1));
          else if (e.key === "ArrowRight") setHover((h) => Math.min(stops.length - 1, (h ?? -1) + 1));
          else if (e.key === "Escape") setHover(null);
          else return;
          e.preventDefault();
        }}
      >
        {/* grade e eixo Y */}
        {ticksY.map((t, i) => (
          <g key={`y${i}`}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} className="stroke-border" strokeDasharray={i === 0 ? undefined : "2 4"} />
            <text x={PAD.left - 6} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted text-[10px] tabular-nums">
              {formatMetric(t, metric.unit)}
            </text>
          </g>
        ))}
        {/* eixo X */}
        {ticksX.map((t, i) => (
          <text
            key={`x${i}`}
            x={x(t)}
            y={H - 6}
            textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"}
            className="fill-muted text-[10px] tabular-nums"
          >
            {dateTime(t)}
          </text>
        ))}
        {/* linhas de referência */}
        {thresholds
          .filter((t) => t.value >= y0 && t.value <= y1)
          .map((t) => (
            <line
              key={t.value}
              x1={PAD.left}
              x2={W - PAD.right}
              y1={y(t.value)}
              y2={y(t.value)}
              className={t.tone === "danger" ? "stroke-danger/40" : "stroke-warning/40"}
              strokeDasharray="6 4"
            />
          ))}
        {/* séries */}
        {series.map((s) =>
          splitOnGaps(s.values).map((seg, i) => {
            const d = seg.map((v, j) => `${j === 0 ? "M" : "L"}${x(v.at).toFixed(1)},${y(v.value).toFixed(1)}`).join(" ");
            const st = strokeOf(s);
            return (
              <g key={`${s.key}-${i}`}>
                {isMain(s) && seg.length > 1 && (
                  <path
                    d={`${d} L${x(seg[seg.length - 1].at).toFixed(1)},${PAD.top + IH} L${x(seg[0].at).toFixed(1)},${PAD.top + IH} Z`}
                    className="fill-accent/10"
                  />
                )}
                <path
                  d={d}
                  fill="none"
                  className={st.line}
                  strokeWidth={st.width}
                  strokeDasharray={st.dash}
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
                {/* coleta isolada: um ponto, senão não aparece */}
                {seg.length === 1 && <circle cx={x(seg[0].at)} cy={y(seg[0].value)} r={2.5} className={st.dot} />}
              </g>
            );
          }),
        )}
        {/* pico */}
        {peak && (
          <g>
            <circle cx={x(peak.at)} cy={y(peak.value)} r={4} className="fill-surface stroke-danger" strokeWidth={2} />
          </g>
        )}
        {/* cursor */}
        {active && (
          <g>
            <line x1={x(active.at)} x2={x(active.at)} y1={PAD.top} y2={PAD.top + IH} className="stroke-foreground/40" />
            {series.map((s) => {
              const v = valueAt(s, active.at);
              return v === undefined ? null : (
                <circle key={s.key} cx={x(active.at)} cy={y(v)} r={3} className={strokeOf(s).dot} />
              );
            })}
          </g>
        )}
      </svg>
      {active && (
        <div
          role="status"
          className={cn(
            "pointer-events-none absolute top-1 rounded-lg bg-foreground px-2.5 py-1.5 text-xs text-background shadow-lg",
            x(active.at) > W / 2 ? "left-14" : "right-3",
          )}
        >
          <p className="font-medium tabular-nums">{dateTime(active.at)}</p>
          {series.map((s) => {
            const v = valueAt(s, active.at);
            return v === undefined ? null : (
              <p key={s.key} className="tabular-nums">
                {s.label}: <span className="font-semibold">{formatMetric(v, metric.unit)}</span>
              </p>
            );
          })}
          {detailAt?.(active.at) && <p className="tabular-nums opacity-80">{detailAt(active.at)}</p>}
        </div>
      )}
    </div>
  );
}
