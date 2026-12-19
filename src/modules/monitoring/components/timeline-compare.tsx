"use client";

import { Info } from "lucide-react";
import { STALE_MS, ageLabel, formatMetric, seriesStats, seriesValues, yDomain, type MetricDef, type Restart, type SeriesValue } from "../timeline";
import type { TrendPoint } from "../trend";

const SW = 300;
const SH = 40;

const dateTime = (at: number) =>
  new Date(at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export type CompareNode = { id: string; label: string; color: string };

/** Mini gráfico de um nó: as coletas dele ligadas, na escala comum do cartão. */
function Sparkline({
  values,
  color,
  from,
  to,
  lo,
  hi,
  thresholds,
  peak,
  restarts,
}: {
  values: SeriesValue[];
  color: string;
  from: number;
  to: number;
  lo: number;
  hi: number;
  thresholds: number[];
  peak: SeriesValue | null;
  restarts: Restart[];
}) {
  const span = Math.max(1, to - from);
  const x = (at: number) => ((Math.min(Math.max(at, from), to) - from) / span) * SW;
  const y = (v: number) => SH - 3 - ((v - lo) / (hi - lo || 1)) * (SH - 6);
  const d = values.map((v, i) => `${i ? "L" : "M"}${x(v.at).toFixed(1)},${y(v.value).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${SW} ${SH}`} preserveAspectRatio="none" className="h-10 w-full" aria-hidden>
      <rect x={0} y={0} width={SW} height={SH} rx={4} className="fill-surface-2/50" />
      {thresholds
        .filter((t) => t >= lo && t <= hi)
        .map((t) => (
          <line key={t} x1={0} x2={SW} y1={y(t)} y2={y(t)} className="stroke-warning/30" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
        ))}
      {restarts.map((r, i) => (
        <line key={i} x1={x(r.at)} x2={x(r.at)} y1={0} y2={SH} style={{ stroke: "var(--warning)" }} strokeWidth={1.5} strokeDasharray={r.exact ? undefined : "2 2"} vectorEffect="non-scaling-stroke" />
      ))}
      {values.length > 1 && (
        <>
          <path d={`${d} L${x(values[values.length - 1].at).toFixed(1)},${SH} L${x(values[0].at).toFixed(1)},${SH} Z`} style={{ fill: color }} opacity={0.12} />
          <path d={d} fill="none" style={{ stroke: color }} strokeWidth={1.75} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </>
      )}
      {values.length === 1 && <circle cx={x(values[0].at)} cy={y(values[0].value)} r={2.5} style={{ fill: color }} />}
      {peak && <circle cx={x(peak.at)} cy={y(peak.value)} r={2.5} className="fill-surface stroke-danger" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}

/**
 * Cartão de comparação entre os nós do cluster ("Todos"): uma linha por nó, com mini gráfico na
 * mesma escala, última leitura, pico e média. Sobrepor as linhas no mesmo gráfico não se lê quando
 * o balanceador troca de nó a cada coleta; lado a lado, cada nó fica contínuo e comparável.
 */
export function NodeCompareCard({
  metric,
  points,
  nodes,
  from,
  to,
  restarts,
  onPickNode,
}: {
  metric: MetricDef;
  points: TrendPoint[];
  nodes: CompareNode[];
  from: number;
  to: number;
  restarts: Restart[];
  onPickNode: (node: string) => void;
}) {
  const main = metric.series.find((s) => !s.secondary && !s.alt && !s.limit) ?? metric.series[0];
  const rows = nodes
    .map((n) => {
      const mine = points.filter((p) => (p.clusterNode ?? "") === n.id);
      const values = seriesValues(mine, main.get);
      const stats = seriesStats(values);
      const last = stats ? mine.find((p) => p.at === stats.last.at) : undefined;
      const stale = stats ? to - stats.last.at > STALE_MS : false;
      return { node: n, values, stats, stale, detail: last && metric.detail ? metric.detail(last) : null };
    })
    .filter((r) => r.stats);
  const [lo, hi] = yDomain(
    rows.flatMap((r) => r.values.map((v) => v.value)),
    metric.unit,
    (metric.thresholds ?? []).map((t) => t.value),
  );
  // O maior pico aparece em destaque só quando um nó com leitura atual se diferencia (empate ou
  // nó desatualizado não destaca ninguém: o pico de ontem não é o problema de agora).
  const fresh = rows.filter((r) => !r.stale);
  const max = fresh.reduce<number | null>((m, r) => (m === null || r.stats!.peak.value > m ? r.stats!.peak.value : m), null);
  const top = fresh.length > 1 && fresh.filter((r) => r.stats!.peak.value === max).length === 1 ? max : null;

  return (
    <section className="rounded-xl bg-surface px-4 pb-3 pt-3.5 shadow-sm" aria-label={`${metric.title} por nó`}>
      <h3 className="flex min-w-0 items-center gap-1.5 text-sm font-semibold">
        <span className="truncate">{metric.title}</span>
        <span title={metric.hint} aria-label={metric.hint} role="img" className="inline-flex shrink-0 cursor-help">
          <Info className="size-3.5 text-muted/70" aria-hidden />
        </span>
        <span className="ml-auto text-[11px] font-normal text-muted">por nó, mesma escala</span>
      </h3>
      {rows.length === 0 ? (
        <p className="mt-2 rounded-lg bg-surface-2/60 px-3 py-6 text-center text-xs text-muted">Sem dados no período.</p>
      ) : (
        <table className="mt-2 w-full table-fixed text-xs tabular-nums">
          <thead>
            <tr className="text-left text-[10px] tracking-wide text-muted uppercase">
              <th className="w-28 pb-1 font-medium">Nó</th>
              <th className="pb-1 font-medium" />
              <th className="w-24 pb-1 text-right font-medium">Última</th>
              <th className="w-20 pb-1 text-right font-medium">Pico</th>
              <th className="w-20 pb-1 text-right font-medium">Média</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ node, values, stats, stale, detail }) => (
              <tr
                key={node.id}
                className={stale ? "border-t border-border/50 opacity-55" : "border-t border-border/50"}
                title={stale ? `Última coleta deste nó ${ageLabel(to - stats!.last.at)} (${dateTime(stats!.last.at)}): os valores não são atuais.` : undefined}
              >
                <td className="py-1.5 pr-2">
                  <button
                    type="button"
                    onClick={() => onPickNode(node.id)}
                    disabled={!node.id}
                    className="inline-flex max-w-full items-center gap-1.5 rounded px-1 py-0.5 text-left font-medium transition-colors hover:bg-surface-2 disabled:pointer-events-none"
                    title={node.id ? `Ver os gráficos de ${node.label}` : undefined}
                  >
                    <span className="size-2 shrink-0 rounded-full" style={{ background: node.color }} aria-hidden />
                    <span className="truncate">{node.label}</span>
                  </button>
                  <p className="pl-4.5 text-[10px] text-muted">
                    {stats!.count} coleta(s)
                    {stale && <span className="text-warning"> · desatualizado</span>}
                  </p>
                </td>
                <td className="py-1.5">
                  <Sparkline
                    values={values}
                    color={node.color}
                    from={from}
                    to={to}
                    lo={lo}
                    hi={hi}
                    thresholds={(metric.thresholds ?? []).map((t) => t.value)}
                    peak={stats!.peak}
                    restarts={restarts.filter((r) => (r.node ?? "") === node.id)}
                  />
                </td>
                <td className="py-1.5 text-right" title={`Coleta de ${dateTime(stats!.last.at)}`}>
                  <p className="font-semibold">{formatMetric(stats!.last.value, metric.unit)}</p>
                  {stale ? (
                    <p className="text-[10px] font-medium text-warning">{ageLabel(to - stats!.last.at)}</p>
                  ) : (
                    detail && <p className="truncate text-[10px] text-muted" title={detail}>{detail.split(" · ")[0]}</p>
                  )}
                </td>
                <td className="py-1.5 text-right" title={`Pico em ${dateTime(stats!.peak.at)}`}>
                  <span className={!stale && stats!.peak.value === top ? "font-semibold text-danger" : ""}>{formatMetric(stats!.peak.value, metric.unit)}</span>
                </td>
                <td className="py-1.5 text-right">{formatMetric(stats!.avg, metric.unit)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
