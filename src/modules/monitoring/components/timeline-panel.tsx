"use client";

import { useMemo, useState } from "react";
import { ChartLine, Download, Info, RotateCcw } from "lucide-react";
import { inlineFieldSm, inlineSelectSm } from "./field-styles";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import type { TrendResult } from "../history";
import {
  TIMELINE_METRICS,
  TIMELINE_RANGES,
  clusterNodes,
  detectRestarts,
  filterByNode,
  formatMetric,
  nodeLabels,
  nodeSegments,
  otherNodeBands,
  pointsInRange,
  seriesStats,
  seriesValues,
  timelineCsv,
  timelineJson,
  type MetricDef,
  type Restart,
  type SeriesValue,
  type TimelineRange,
} from "../timeline";
import type { TrendPoint } from "../trend";
import { TimelineChart, isMainSeries, seriesStyle, type ChartBand, type ChartRestart, type ChartSeries } from "./timeline-chart";

const dateTime = (at: number) =>
  new Date(at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

const NO_NODE = "";
const nodeColor = (index: number) => `var(--chart-${(index % 6) + 1})`;

/** Amostra da legenda no mesmo estilo da linha do gráfico. */
function LegendSwatch({ s }: { s: ChartSeries }) {
  const st = seriesStyle(s);
  if (s.limit || s.secondary) return <span className="w-3.5 border-t-[1.5px] border-dashed" style={{ borderColor: st.color }} aria-hidden />;
  return <span className="size-2 rounded-full" style={{ background: st.color }} aria-hidden />;
}

/** Como o cartão desenha os nós: instância única, um nó escolhido ou todos (uma linha por nó). */
type View =
  | { kind: "single" }
  | { kind: "node"; node: string }
  | { kind: "all"; nodes: string[]; labels: Record<string, string>; colors: Record<string, string> };

type CardProps = {
  metric: MetricDef;
  /** Coletas do período já filtradas pelo nó escolhido (ou todas). */
  points: TrendPoint[];
  /** Todas as coletas do período, de qualquer nó (para saber quando outro nó atendeu). */
  envPoints: TrendPoint[];
  from: number;
  to: number;
  view: View;
  bands: ChartBand[];
  restarts: ChartRestart[];
  nodeName: (node: string | null | undefined) => string;
  onPickNode: (node: string) => void;
};

function buildSeries({ metric, points, envPoints, view }: Pick<CardProps, "metric" | "points" | "envPoints" | "view">): ChartSeries[] {
  const envAts = envPoints.map((p) => p.at);
  if (view.kind === "all") {
    const main = metric.series.find((s) => !s.secondary && !s.alt && !s.limit) ?? metric.series[0];
    const out: ChartSeries[] = [];
    for (const node of view.nodes) {
      const mine = points.filter((p) => (p.clusterNode ?? NO_NODE) === node);
      const values = seriesValues(mine, main.get);
      if (values.length === 0) continue;
      const { segments, bridges } = nodeSegments(values, envAts, new Set(mine.map((p) => p.at)));
      out.push({ key: `${main.key}-${node || "sem-no"}`, node, label: view.labels[node], color: view.colors[node], values, segments, bridges });
    }
    // Limites (ex.: 90% do -Xmx) valem para o ambiente: uma linha só.
    for (const s of metric.series.filter((x) => x.limit)) out.push({ key: s.key, label: s.label, limit: true, values: seriesValues(points, s.get) });
    return out;
  }
  return metric.series.map((s) => {
    const values = seriesValues(points, s.get);
    const base: ChartSeries = { key: s.key, label: s.label, secondary: s.secondary, alt: s.alt, limit: s.limit, values };
    if (view.kind !== "node" || s.limit) return base;
    return { ...base, ...nodeSegments(values, envAts, new Set(points.map((p) => p.at))) };
  });
}

function MetricCard(props: CardProps) {
  const { metric, points, from, to, view, bands, restarts, nodeName, onPickNode } = props;
  const series = buildSeries(props);
  const mainValues: SeriesValue[] = series
    .filter(isMainSeries)
    .flatMap((s) => s.values)
    .sort((a, b) => a.at - b.at);
  const stats = seriesStats(mainValues);
  // O maior valor entre as séries medidas (o pico da JVM costuma ser maior que o uso na coleta).
  // Linhas de limite ficam de fora: são referência, não medição.
  const peakAll = seriesStats(series.filter((s) => !s.limit).flatMap((s) => s.values));
  const legend = series.filter((s) => s.values.length > 0);
  const pointAt = (at: number) => points.find((x) => x.at === at);
  const detailAt = (at: number) => {
    const p = metric.detail ? pointAt(at) : undefined;
    return p ? metric.detail!(p) : null;
  };
  const lastDetail = stats ? detailAt(stats.last.at) : null;
  const multi = view.kind === "all";
  const nodeOf = (at: number) => (multi ? nodeName(pointAt(at)?.clusterNode) : null);

  return (
    <section className="space-y-2 rounded-xl bg-surface px-4 pb-3 pt-3.5 shadow-sm" aria-label={metric.title}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <h3 className="flex min-w-0 items-center gap-1.5 text-sm font-semibold">
          <span className="truncate">{metric.title}</span>
          <span title={metric.hint} aria-label={metric.hint} role="img" className="inline-flex shrink-0 cursor-help">
            <Info className="size-3.5 text-muted/70" aria-hidden />
          </span>
        </h3>
        {legend.length > 1 && (
          <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-0.5 text-[11px] text-muted">
            {legend.map((s) =>
              multi && !s.limit && s.node ? (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => onPickNode(s.node ?? NO_NODE)}
                  className="inline-flex items-center gap-1.5 rounded px-1 transition-colors hover:bg-surface-2 hover:text-foreground"
                  title="Ver só este nó"
                >
                  <LegendSwatch s={s} />
                  {s.label}
                </button>
              ) : (
                <span key={s.key} className="inline-flex items-center gap-1.5">
                  <LegendSwatch s={s} />
                  {s.label}
                </span>
              ),
            )}
          </div>
        )}
      </div>
      {stats && (
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <p className="text-2xl font-semibold leading-none tracking-tight tabular-nums">{formatMetric(stats.last.value, metric.unit)}</p>
          {lastDetail && <p className="text-xs text-muted tabular-nums">{lastDetail}</p>}
          <p className="text-[11px] text-muted" title={`Coleta de ${dateTime(stats.last.at)}`}>
            {multi ? `última coleta · ${nodeOf(stats.last.at)}` : `às ${dateTime(stats.last.at)}`}
          </p>
        </div>
      )}
      {!stats ? (
        <p className="rounded-lg bg-surface-2/60 px-3 py-8 text-center text-xs text-muted">Sem dados no período.</p>
      ) : (
        <>
          <TimelineChart
            metric={metric}
            series={series}
            from={from}
            to={to}
            peak={peakAll?.peak ?? null}
            detailAt={metric.detail ? detailAt : undefined}
            bands={bands}
            restarts={restarts}
          />
          <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted tabular-nums">
            <span title={`Pico em ${dateTime(peakAll!.peak.at)}`}>
              Pico <span className="font-medium text-danger">{formatMetric(peakAll!.peak.value, metric.unit)}</span>{" "}
              <span className="text-[11px]">
                {dateTime(peakAll!.peak.at)}
                {multi && ` · ${nodeOf(peakAll!.peak.at)}`}
              </span>
            </span>
            <span title={`${stats.count} coleta(s)`}>
              Média <span className="font-medium text-foreground">{formatMetric(stats.avg, metric.unit)}</span>
            </span>
            <span title={`Mínimo em ${dateTime(stats.min.at)}`}>
              Mín. <span className="font-medium text-foreground">{formatMetric(stats.min.value, metric.unit)}</span>
            </span>
          </p>
        </>
      )}
    </section>
  );
}

/** Reinícios do período, em linguagem direta: qual nó, quando e com que certeza. */
function RestartsStrip({ restarts, nodeName, color }: { restarts: Restart[]; nodeName: (n: string | null | undefined) => string; color: (n: string | null) => string }) {
  if (restarts.length === 0) {
    return (
      <p className="flex items-center gap-2 rounded-xl bg-surface px-4 py-2.5 text-xs text-muted shadow-sm">
        <RotateCcw className="size-3.5 text-success" aria-hidden />
        Nenhum reinício identificado no período.
      </p>
    );
  }
  return (
    <div className="rounded-xl bg-surface px-4 py-3 shadow-sm">
      <p className="flex items-center gap-2 text-sm font-semibold">
        <RotateCcw className="size-4 text-warning" aria-hidden />
        {restarts.length === 1 ? "1 reinício no período" : `${restarts.length} reinícios no período`}
        <span className="font-normal text-xs text-muted">marcados com ↻ em todos os gráficos</span>
      </p>
      <ul className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-xs tabular-nums">
        {restarts.map((r, i) => (
          <li key={i} className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full" style={{ background: color(r.node) }} aria-hidden />
            <span className="font-medium">{nodeName(r.node)}</span>
            {r.exact ? (
              <span>às {dateTime(r.at)}</span>
            ) : (
              <span title="Deduzido pelos picos da JVM, que zeram quando ela reinicia. O horário exato aparece nas coletas novas, depois da migration 20261219000021.">
                entre {dateTime(r.after ?? r.at)} e {dateTime(r.at)} <span className="text-muted">(provável)</span>
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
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
 * horário), média, mínimo e reinícios. Em cluster, cada coleta é atendida por um nó (sufixo do
 * JSESSIONID): "Todos" desenha uma linha por nó; com um nó escolhido, as faixas hachuradas mostram
 * quando as coletas foram para outro nó. O período é o mesmo para todos os nós (termina na última
 * coleta do ambiente). Exporta o período em CSV ou JSON.
 */
export function TimelinePanel({ trend, envName }: { trend: TrendResult | null; envName: string }) {
  const [range, setRange] = useState<TimelineRange>("24h");
  const [node, setNode] = useState<string | null>(null);
  const all = useMemo(() => (trend?.available ? trend.points : []), [trend]);
  const nodes = useMemo(() => clusterNodes(all), [all]);
  const labels = useMemo(() => nodeLabels(nodes), [nodes]);
  const cluster = nodes.length > 1;
  // Nó escolhido que sumiu do histórico (ex.: troca de ambiente) volta para "todos".
  const activeNode = node && nodes.includes(node) ? node : null;
  const envPoints = useMemo(() => pointsInRange(all, range), [all, range]);
  const points = useMemo(() => filterByNode(envPoints, activeNode), [envPoints, activeNode]);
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
  // Mesmo período para qualquer nó: termina na última coleta do ambiente.
  const to = envPoints.length ? envPoints[envPoints.length - 1].at : 0;
  const rangeMs = TIMELINE_RANGES.find((r) => r.id === range)!.ms;
  // O eixo cobre o período inteiro, para ficar claro quando o histórico ainda é curto.
  const from = to - rangeMs;
  const first = trend.points[0];
  const baseName = `linha-do-tempo-${fileSafe(envName)}${activeNode ? `-${fileSafe(activeNode)}` : ""}-${range}`;

  const hasUnnamed = cluster && envPoints.some((p) => !p.clusterNode);
  const nodeKeys = [...nodes, ...(hasUnnamed ? [NO_NODE] : [])];
  const nodeName = (n: string | null | undefined) => (n ? (labels[n] ?? n) : cluster ? "Sem nó identificado" : "Servidor");
  const colors = Object.fromEntries(nodeKeys.map((n, i) => [n, n === NO_NODE ? "var(--muted)" : nodeColor(i)]));
  const colorOf = (n: string | null) => (cluster ? (colors[n ?? NO_NODE] ?? "var(--warning)") : "var(--warning)");
  const view: View = !cluster ? { kind: "single" } : activeNode ? { kind: "node", node: activeNode } : { kind: "all", nodes: nodeKeys, labels: { ...labels, [NO_NODE]: "Sem nó identificado" }, colors };

  // Reinícios: procurados no histórico inteiro (precisa da coleta anterior ao período) e mostrados no período.
  const restarts = detectRestarts(all, from).filter((r) => r.at >= from && r.at <= to && (!activeNode || r.node === activeNode));
  const chartRestarts: ChartRestart[] = restarts.map((r) => ({ at: r.at, after: r.after, exact: r.exact, label: nodeName(r.node), color: cluster ? colorOf(r.node) : undefined }));
  const bands = activeNode ? otherNodeBands(envPoints, activeNode, from, to) : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Tabs label="Período da linha do tempo" items={ranges} value={range} onChange={setRange} variant="segment" />
        {/* Com um nó só (ou instância única) não há o que filtrar. */}
        {cluster && (
          <label className={inlineFieldSm} title={activeNode ?? undefined}>
            <span>Nó</span>
            <select value={activeNode ?? ""} onChange={(e) => setNode(e.target.value || null)} className={inlineSelectSm}>
              <option value="">Todos ({nodes.length}), uma linha por nó</option>
              {nodes.map((n) => (
                <option key={n} value={n}>
                  {labels[n]}
                </option>
              ))}
            </select>
          </label>
        )}
        <p className="text-xs text-muted tabular-nums" title={first ? `Histórico desde ${dateTime(first.at)}` : undefined}>
          {points.length} coleta(s){activeNode && ` deste nó, de ${envPoints.length} do ambiente`}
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

      {cluster && (
        <p className="flex items-start gap-2 text-xs text-muted">
          <Info className="mt-px size-3.5 shrink-0" aria-hidden />
          <span>
            Em cluster, cada coleta é atendida por um nó (o balanceador escolhe).{" "}
            {activeNode ? (
              <>
                <span className="font-medium text-foreground">{labels[activeNode]}</span>: as faixas hachuradas são períodos em que as
                coletas foram para outro nó, ou seja, o valor deste nó não foi medido ali. Isso não indica que ele estava fora.
              </>
            ) : (
              <>Cada nó tem uma linha e uma cor; pontilhado é período sem medição daquele nó. Clique num nó na legenda para ver só ele.</>
            )}
          </span>
        </p>
      )}

      {points.length >= 2 && <RestartsStrip restarts={restarts} nodeName={nodeName} color={colorOf} />}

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
            <MetricCard
              key={m.id}
              metric={m}
              points={points}
              envPoints={envPoints}
              from={from}
              to={to}
              view={view}
              bands={bands}
              restarts={chartRestarts}
              nodeName={nodeName}
              onPickNode={(n) => n && setNode(n)}
            />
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
