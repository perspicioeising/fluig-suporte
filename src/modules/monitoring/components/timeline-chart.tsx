"use client";

import { useId, useState } from "react";
import { cn } from "@/lib/utils";
import { formatMetric, niceScale, splitOnGaps, yDomain, type MetricDef, type SeriesValue } from "../timeline";

const W = 640;
const H = 176;
const PAD = { top: 14, right: 12, bottom: 30, left: 56 };
/** Faixa fina de cobertura (nó escolhido): logo abaixo da área do gráfico. */
const STRIP_H = 4;
const IW = W - PAD.left - PAD.right;
const IH = H - PAD.top - PAD.bottom;

const dateTime = (at: number) =>
  new Date(at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export type ChartSeries = {
  key: string;
  label: string;
  secondary?: boolean;
  alt?: boolean;
  limit?: boolean;
  values: SeriesValue[];
  /** Cor CSS da linha (ex.: "var(--chart-2)"). Sem ela, a cor vem do tipo da série. */
  color?: string;
  /** Trechos já calculados (série de um nó do cluster). Sem eles, a linha quebra nas lacunas de coleta. */
  segments?: SeriesValue[][];
  /** Ligações entre trechos em que o nó não foi medido (as coletas foram para outro nó). */
  bridges?: [SeriesValue, SeriesValue][];
};

export type ChartBand = { from: number; to: number };
export type ChartRestart = { at: number; after?: number; exact: boolean; label: string; color?: string };

export const isMainSeries = (s: ChartSeries) => !s.secondary && !s.alt && !s.limit;

/** Cor e traço de cada tipo de série (principal, alternativa, pico tracejado, limite). */
export function seriesStyle(s: ChartSeries) {
  if (s.limit) return { color: s.color ?? "var(--danger)", width: 1.25, dash: "6 4", opacity: 0.7 };
  if (s.secondary) return { color: s.color ?? "var(--muted)", width: 1.25, dash: "4 3", opacity: 0.9 };
  if (s.alt) return { color: s.color ?? "var(--chart-2)", width: 1.5, dash: undefined, opacity: 1 };
  return { color: s.color ?? "var(--chart-1)", width: 2, dash: undefined, opacity: 1 };
}

/**
 * Curva suave que passa por todos os pontos sem inventar picos nem vales: entre duas coletas o
 * valor desenhado fica sempre entre os dois valores medidos (interpolação monotônica, a mesma
 * do "monotoneX" do d3).
 */
function smoothPath(pts: [number, number][]): string {
  const n = pts.length;
  const f = (v: number) => v.toFixed(1);
  if (n === 0) return "";
  if (n < 3) return pts.map(([x, y], i) => `${i ? "L" : "M"}${f(x)},${f(y)}`).join(" ");
  const dx: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1][0] - pts[i][0];
    m[i] = dx[i] ? (pts[i + 1][1] - pts[i][1]) / dx[i] : 0;
  }
  const t: number[] = [m[0]];
  for (let i = 1; i < n - 1; i++) {
    t[i] = m[i - 1] * m[i] <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / m[i - 1] + (dx[i] + 2 * dx[i - 1]) / m[i]);
  }
  t[n - 1] = m[n - 2];
  let d = `M${f(pts[0][0])},${f(pts[0][1])}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += ` C${f(pts[i][0] + h)},${f(pts[i][1] + t[i] * h)} ${f(pts[i + 1][0] - h)},${f(pts[i + 1][1] - t[i + 1] * h)} ${f(pts[i + 1][0])},${f(pts[i + 1][1])}`;
  }
  return d;
}

/**
 * Gráfico da linha do tempo: escala com números redondos, linhas de referência, área em degradê,
 * marcador do pico, faixa fina de cobertura do nó (medido x outro nó), reinícios e leitura do valor ao passar o
 * mouse (ou com as setas do teclado). SVG puro, escala pelo container.
 */
export function TimelineChart({
  metric,
  series,
  from,
  to,
  peak,
  detailAt,
  bands = [],
  restarts = [],
}: {
  metric: MetricDef;
  series: ChartSeries[];
  from: number;
  to: number;
  /** Pico da série principal, marcado no gráfico. */
  peak: SeriesValue | null;
  /** Valores absolutos da coleta, mostrados no balão (ex.: "12,1 GB de 16 GB"). */
  detailAt?: (at: number) => string | null;
  bands?: ChartBand[];
  restarts?: ChartRestart[];
}) {
  const uid = useId().replace(/[^\w-]/g, "");
  const [hover, setHover] = useState<number | null>(null);
  const all = series.flatMap((s) => s.values.map((v) => v.value));
  const thresholds = metric.thresholds ?? [];
  const [d0, d1] = yDomain(all, metric.unit, thresholds.map((t) => t.value));
  const scale = niceScale(d0, d1, metric.unit);
  const [y0, y1] = [scale.lo, scale.hi];
  const span = Math.max(1, to - from);
  const x = (at: number) => PAD.left + ((Math.min(Math.max(at, from), to) - from) / span) * IW;
  const y = (v: number) => PAD.top + IH - ((v - y0) / (y1 - y0 || 1)) * IH;

  const mains = series.filter(isMainSeries);
  // Cursor "gruda" em qualquer coleta das séries principais (em "Todos", de qualquer nó).
  const stops = [...new Set(mains.flatMap((s) => s.values.map((v) => v.at)))].sort((a, b) => a - b);
  const active = hover !== null ? stops[hover] : null;
  const ticksX = [0, 0.25, 0.5, 0.75, 1].map((k) => from + span * k);
  const areaFor = mains.length === 1 ? mains[0].key : null;

  function nearest(clientX: number, rect: DOMRect) {
    if (stops.length === 0) return null;
    const at = from + (((clientX - rect.left) / rect.width) * W - PAD.left) / IW * span;
    let best = 0;
    for (let i = 1; i < stops.length; i++) if (Math.abs(stops[i] - at) < Math.abs(stops[best] - at)) best = i;
    return best;
  }

  const valueAt = (s: ChartSeries, at: number) => s.values.find((v) => v.at === at)?.value;
  const pathOf = (seg: SeriesValue[]) => smoothPath(seg.map((v) => [x(v.at), y(v.value)]));

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full touch-none select-none rounded-md outline-none focus-visible:ring-2 focus-visible:ring-accent"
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
        <defs>
          {mains.map((s) => (
            <linearGradient key={s.key} id={`${uid}-g-${s.key}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" style={{ stopColor: seriesStyle(s).color, stopOpacity: 0.28 }} />
              <stop offset="100%" style={{ stopColor: seriesStyle(s).color, stopOpacity: 0 }} />
            </linearGradient>
          ))}
        </defs>

        {/* grade e eixo Y (números redondos) */}
        {scale.ticks.map((t, i) => (
          <g key={`y${i}`}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} className="stroke-border" strokeDasharray={i === 0 ? undefined : "2 4"} />
            <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted text-[10px] tabular-nums">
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
            textAnchor={i === 0 ? "start" : i === ticksX.length - 1 ? "end" : "middle"}
            className="fill-muted text-[10px] tabular-nums"
          >
            {dateTime(t)}
          </text>
        ))}
        {/* linhas de referência (atenção e crítico) */}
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
        {series.map((s) => {
          const st = seriesStyle(s);
          const segs = s.segments ?? splitOnGaps(s.values);
          return (
            <g key={s.key} style={{ stroke: st.color, opacity: st.opacity }}>
              {(s.bridges ?? []).map(([a, b], i) => (
                <line
                  key={`br${i}`}
                  x1={x(a.at)}
                  y1={y(a.value)}
                  x2={x(b.at)}
                  y2={y(b.value)}
                  strokeWidth={1.25}
                  strokeDasharray="1 4"
                  strokeLinecap="round"
                  opacity={0.45}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              {segs.map((seg, i) => {
                const d = pathOf(seg);
                return (
                  <g key={i}>
                    {areaFor === s.key && seg.length > 1 && (
                      <path
                        d={`${d} L${x(seg[seg.length - 1].at).toFixed(1)},${PAD.top + IH} L${x(seg[0].at).toFixed(1)},${PAD.top + IH} Z`}
                        fill={`url(#${uid}-g-${s.key})`}
                        stroke="none"
                      />
                    )}
                    {seg.length > 1 && (
                      <path d={d} fill="none" strokeWidth={st.width} strokeDasharray={st.dash} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                    )}
                    {/* coleta isolada: um ponto, senão não aparece */}
                    {seg.length === 1 && <circle cx={x(seg[0].at)} cy={y(seg[0].value)} r={2.5} style={{ fill: st.color }} stroke="none" />}
                  </g>
                );
              })}
            </g>
          );
        })}

        {/* cobertura do nó escolhido: medido (cor da série) x coletas em outro nó (cinza) */}
        {bands.length > 0 && (
          <g>
            <rect x={PAD.left} y={PAD.top + IH + 3} width={IW} height={STRIP_H} rx={2} className="fill-surface-2" />
            {bands.map((b, i) => {
              const bx = x(b.from);
              return (
                <rect key={`band${i}`} x={bx} y={PAD.top + IH + 3} width={Math.max(2, x(b.to) - bx)} height={STRIP_H} className="fill-muted/45">
                  <title>{`Sem coleta deste nó entre ${dateTime(b.from)} e ${dateTime(b.to)}: as coletas foram atendidas por outro nó do cluster.`}</title>
                </rect>
              );
            })}
            {(mains[0]?.segments ?? []).map((seg, i) => {
              const sx = x(seg[0].at);
              return (
                <rect key={`cov${i}`} x={sx - 1} y={PAD.top + IH + 3} width={Math.max(2, x(seg[seg.length - 1].at) - sx + 2)} height={STRIP_H} rx={1} style={{ fill: seriesStyle(mains[0]).color }}>
                  <title>{`Medido neste nó de ${dateTime(seg[0].at)} a ${dateTime(seg[seg.length - 1].at)} (${seg.length} coleta(s))`}</title>
                </rect>
              );
            })}
          </g>
        )}

        {/* reinícios */}
        {restarts.map((r, i) => {
          const rx = x(r.at);
          const color = r.color ?? "var(--warning)";
          const text = r.exact
            ? `${r.label}: reinício às ${dateTime(r.at)} (início da JVM informado pelo Fluig)`
            : `${r.label}: reinício provável entre ${dateTime(r.after ?? r.at)} e ${dateTime(r.at)} (os picos da JVM zeraram)`;
          return (
            <g key={`r${i}`}>
              <title>{text}</title>
              {/* provável: colchete fino no topo marcando o intervalo em que aconteceu */}
              {!r.exact && r.after !== undefined && (
                <path
                  d={`M${x(r.after)},${PAD.top + 5} V${PAD.top} H${rx}`}
                  fill="none"
                  style={{ stroke: color }}
                  strokeWidth={1.25}
                  strokeDasharray="3 3"
                  vectorEffect="non-scaling-stroke"
                />
              )}
              <line x1={rx} x2={rx} y1={PAD.top} y2={PAD.top + IH} style={{ stroke: color }} strokeWidth={1.5} strokeDasharray={r.exact ? undefined : "3 3"} vectorEffect="non-scaling-stroke" />
              <circle cx={rx} cy={PAD.top} r={5.5} style={{ fill: color }} />
              <path d={`M${rx - 2.6},${PAD.top - 0.6} a2.6,2.6 0 1 0 2.6,-2.6`} fill="none" className="stroke-background" strokeWidth={1.3} strokeLinecap="round" />
            </g>
          );
        })}

        {/* pico */}
        {peak && <circle cx={x(peak.at)} cy={y(peak.value)} r={4} className="fill-surface stroke-danger" strokeWidth={2} />}

        {/* cursor */}
        {active !== null && (
          <g>
            <line x1={x(active)} x2={x(active)} y1={PAD.top} y2={PAD.top + IH} className="stroke-foreground/40" />
            {series.map((s) => {
              const v = valueAt(s, active);
              return v === undefined ? null : <circle key={s.key} cx={x(active)} cy={y(v)} r={3.5} style={{ fill: seriesStyle(s).color }} className="stroke-surface" strokeWidth={1.5} />;
            })}
          </g>
        )}
      </svg>
      {active !== null && (
        <div
          role="status"
          className={cn(
            "pointer-events-none absolute top-1 z-10 min-w-36 rounded-lg bg-foreground px-2.5 py-1.5 text-xs text-background shadow-lg",
            x(active) > W / 2 ? "left-14" : "right-3",
          )}
        >
          <p className="font-medium tabular-nums">{dateTime(active)}</p>
          {series.map((s) => {
            const v = valueAt(s, active);
            return v === undefined ? null : (
              <p key={s.key} className="flex items-center gap-1.5 tabular-nums">
                <span className="size-2 shrink-0 rounded-full" style={{ background: seriesStyle(s).color }} aria-hidden />
                {s.label}: <span className="font-semibold">{formatMetric(v, metric.unit)}</span>
              </p>
            );
          })}
          {detailAt?.(active) && <p className="tabular-nums opacity-80">{detailAt(active)}</p>}
        </div>
      )}
    </div>
  );
}
