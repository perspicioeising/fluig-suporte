"use client";

import { useId } from "react";
import {
  ArrowDown,
  ArrowUp,
  CircleCheck,
  CircleDashed,
  CircleX,
  Cpu,
  HardDrive,
  HeartPulse,
  Info,
  MemoryStick,
  Network,
  OctagonAlert,
  Server,
  Timer,
  TriangleAlert,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Panel } from "@/components/ui/panel";
import { cn } from "@/lib/utils";
import type { MonitoringSnapshot, MonitoringStatus, ServiceMonitor } from "../analysis";
import { formatBytes, formatInt, formatPct, formatUptime } from "../format";
import { kpiTrend, pctTone, spanLabel, statusSubtitle, type KpiTrend, type Tone } from "../overview";
import type { DiskProjection, TrendPoint } from "../trend";


const TONE_TEXT: Record<Tone, string> = { ok: "text-foreground", warning: "text-warning", danger: "text-danger" };
const TONE_BAR: Record<Tone, string> = { ok: "bg-accent", warning: "bg-warning", danger: "bg-danger" };
const TONE_COLOR: Record<Tone, string> = { ok: "var(--chart-1)", warning: "var(--warning)", danger: "var(--danger)" };


/* ------------------------------ situação ------------------------------ */

const STATUS: Record<MonitoringStatus, { title: string; icon: LucideIcon; ring: string; tint: string; bar: string }> = {
  ok: { title: "Ambiente saudável", icon: CircleCheck, ring: "bg-success/15 text-success", tint: "from-success/10", bar: "bg-success" },
  atencao: { title: "Requer atenção", icon: TriangleAlert, ring: "bg-warning/15 text-warning", tint: "from-warning/10", bar: "bg-warning" },
  critico: { title: "Situação crítica", icon: OctagonAlert, ring: "bg-danger/15 text-danger", tint: "from-danger/10", bar: "bg-danger" },
};

function Chip({ icon: Icon, children, title }: { icon: LucideIcon; children: React.ReactNode; title?: string }) {
  return (
    <span title={title} className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-surface-2 px-2.5 py-1 text-xs text-muted">
      <Icon className="size-3.5 shrink-0" aria-hidden />
      <span className="truncate">{children}</span>
    </span>
  );
}

/**
 * Situação do ambiente: o título diz o estado e o subtítulo diz quantos pontos de atenção há e de
 * que gravidade (o detalhe fica em "Precisa de atenção"). Ao lado, há quanto tempo o Fluig está no
 * ar e, em cluster, qual nó atendeu esta coleta.
 */
export function StatusHero({ snapshot, nodeLabel, nodeCount }: { snapshot: MonitoringSnapshot; nodeLabel: string | null; nodeCount: number }) {
  const st = STATUS[snapshot.status];
  const Icon = st.icon;
  return (
    <section role="status" className={cn("relative overflow-hidden rounded-xl bg-surface bg-linear-to-r to-transparent shadow-sm animate-fade-in", st.tint)}>
      <span className={cn("absolute inset-y-0 left-0 w-1", st.bar)} aria-hidden />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
        <span className={cn("grid size-11 shrink-0 place-items-center rounded-full", st.ring)}>
          <Icon className="size-6" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-base font-semibold">{st.title}</p>
          <p className="text-sm text-muted">{statusSubtitle(snapshot.alerts)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {snapshot.runtime.uptimeMs !== null && (
            <Chip
              icon={Timer}
              title={snapshot.runtime.startedAt !== null ? `Iniciado em ${new Date(snapshot.runtime.startedAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}` : undefined}
            >
              No ar há {formatUptime(snapshot.runtime.uptimeMs)}
            </Chip>
          )}
          {nodeLabel && (
            <Chip icon={Server} title={snapshot.clusterNode ?? undefined}>
              Nó {nodeLabel}
              {nodeCount > 1 && <span className="text-muted/80"> · 1 de {nodeCount} vistos</span>}
            </Chip>
          )}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------ indicadores ------------------------------ */

/** Mini gráfico de área (24 h), largura do cartão. */
function MiniArea({ values, color }: { values: { at: number; value: number }[]; color: string }) {
  const id = useId().replace(/[^\w-]/g, "");
  const W = 200;
  const H = 40;
  if (values.length < 2) return <div className="h-10" aria-hidden />;
  const t0 = values[0].at;
  const t1 = values[values.length - 1].at;
  let lo = Math.min(...values.map((v) => v.value));
  let hi = Math.max(...values.map((v) => v.value));
  if (hi === lo) {
    lo -= 1;
    hi += 1;
  }
  const x = (at: number) => ((at - t0) / (t1 - t0 || 1)) * W;
  const y = (v: number) => H - 3 - ((v - lo) / (hi - lo)) * (H - 8);
  const d = values.map((v, i) => `${i ? "L" : "M"}${x(v.at).toFixed(1)},${y(v.value).toFixed(1)}`).join(" ");
  const last = values[values.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-10 w-full overflow-visible" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" style={{ stopColor: color, stopOpacity: 0.3 }} />
          <stop offset="100%" style={{ stopColor: color, stopOpacity: 0 }} />
        </linearGradient>
      </defs>
      <path d={`${d} L${W},${H} L0,${H} Z`} fill={`url(#${id})`} />
      <path d={d} fill="none" style={{ stroke: color }} strokeWidth={1.75} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      <circle cx={x(last.at)} cy={y(last.value)} r={2.5} style={{ fill: color }} />
    </svg>
  );
}

/** Barra fina com as marcas de 80% e 90%. */
function Meter({ pct, tone }: { pct: number; tone: Tone }) {
  return (
    <div className="relative mt-2.5 h-1.5 rounded-full bg-surface-2" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
      <div className={cn("h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none", TONE_BAR[tone])} style={{ width: `${Math.max(2, Math.min(100, pct))}%` }} />
      <span className="absolute -top-0.5 h-2.5 w-px bg-warning/60" style={{ left: "80%" }} aria-hidden />
      <span className="absolute -top-0.5 h-2.5 w-px bg-danger/60" style={{ left: "90%" }} aria-hidden />
    </div>
  );
}

function deltaText(trend: KpiTrend, format: (n: number) => string): React.ReactNode {
  if (trend.delta === null) return <span className="text-muted/80">tendência após mais coletas</span>;
  const span = spanLabel(trend.spanMs);
  if (Math.abs(trend.delta) < 1e-9) return <>sem variação em {span}</>;
  const Icon = trend.delta > 0 ? ArrowUp : ArrowDown;
  return (
    <span className="inline-flex items-center gap-0.5">
      <Icon className="size-3" aria-hidden />
      {format(Math.abs(trend.delta))} em {span}
    </span>
  );
}

function KpiCard({
  icon: Icon,
  label,
  value,
  sub,
  tone = "ok",
  pct,
  trend,
  formatDelta,
  footer,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  sub?: React.ReactNode;
  tone?: Tone;
  /** Percentual de uso: mostra a barra com as marcas de 80% e 90%. */
  pct?: number | null;
  trend: KpiTrend;
  formatDelta: (n: number) => string;
  footer?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col rounded-xl bg-surface p-4 shadow-sm animate-fade-in">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm text-muted">
          <Icon className="size-4" aria-hidden />
          {label}
        </p>
        {tone !== "ok" && (
          <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", tone === "danger" ? "bg-danger/15 text-danger" : "bg-warning/15 text-warning")}>
            {tone === "danger" ? "crítico" : "atenção"}
          </span>
        )}
      </div>
      <p className={cn("mt-2 truncate text-[28px] font-semibold leading-none tracking-tight tabular-nums", TONE_TEXT[tone])} title={value}>
        {value}
      </p>
      <p className="mt-1.5 min-h-4 truncate text-xs text-muted tabular-nums">{sub ?? " "}</p>
      {pct !== undefined && pct !== null && <Meter pct={pct} tone={tone} />}
      <div className="mt-3">
        <MiniArea values={trend.values} color={TONE_COLOR[tone]} />
      </div>
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px] text-muted tabular-nums">
        <span>{deltaText(trend, formatDelta)}</span>
        {footer}
      </div>
    </div>
  );
}

const pctOf = (used: number | null, max: number | null) => (used !== null && max !== null && max > 0 ? (used / max) * 100 : null);
const pp = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} p.p.`;

function ProjectionNote({ projection }: { projection: DiskProjection | null }) {
  if (!projection) return null;
  if (projection.kind === "enche") {
    const days = projection.days < 1 ? "menos de 1 dia" : `~${Math.round(projection.days)} dias`;
    return (
      <span className={cn("font-medium", projection.days < 30 ? "text-danger" : "text-warning")} title={`Crescimento médio de ${formatBytes(projection.growthPerDay)} por dia (estimativa linear).`}>
        enche em {days}
      </span>
    );
  }
  if (projection.kind === "estavel") return <span className="font-medium text-success">uso estável</span>;
  return <span title={projection.reason}>projeção após mais coletas</span>;
}

/**
 * Os 6 indicadores do ambiente, com a leitura desta coleta, barra de uso (com as marcas de 80% e
 * 90%), mini gráfico e variação das últimas 24 h. Em cluster, a tendência é só do nó que atendeu a
 * coleta, para não misturar nós.
 */
export function OverviewKpis({
  snapshot,
  points,
  node,
  nodeLabel,
  projection,
}: {
  snapshot: MonitoringSnapshot;
  points: TrendPoint[];
  /** Nó cujas coletas formam a tendência (null = instância única). */
  node: string | null;
  nodeLabel: string | null;
  projection: DiskProjection | null;
}) {
  const g = (id: string) => snapshot.gauges.find((x) => x.id === id);
  const heap = g("old-gen") ?? g("heap");
  const mem = g("server-memory");
  const disk = g("disk");
  const t = (get: (p: TrendPoint) => number | null) => kpiTrend(points, get, node);
  const memFree = mem ? mem.max - mem.used : null;
  const diskFree = disk ? disk.max - disk.used : null;
  const healthTone: Tone = snapshot.health && !snapshot.health.ok ? "danger" : snapshot.health && snapshot.health.durationMs >= 2000 ? "warning" : "ok";

  return (
    <div className="space-y-2">
      {nodeLabel && (
        <p className="flex items-center gap-1.5 text-xs text-muted">
          <Info className="size-3.5 shrink-0" aria-hidden />
          <span>
            Valores do nó <span className="font-medium text-foreground">{nodeLabel}</span>, que atendeu esta coleta; a tendência usa só as
            coletas dele. Para comparar os nós, veja a Linha do tempo.
          </span>
        </p>
      )}
      <div className="grid gap-3 @md/main:grid-cols-2 @5xl/main:grid-cols-3">
        <KpiCard
          icon={Users}
          label="Sessões ativas"
          value={snapshot.connectedUsers !== null ? formatInt(snapshot.connectedUsers) : "—"}
          sub="no portal"
          trend={t((p) => p.users)}
          formatDelta={(n) => formatInt(Math.round(n))}
        />
        <KpiCard
          icon={MemoryStick}
          label={heap?.label ?? "Heap"}
          value={heap ? formatPct(heap.pct) : "—"}
          sub={heap ? `${formatBytes(heap.used)} de ${formatBytes(heap.max)}` : undefined}
          tone={pctTone(heap?.pct ?? null)}
          pct={heap?.pct}
          trend={t((p) => pctOf(p.heapUsed, p.heapMax))}
          formatDelta={pp}
        />
        <KpiCard
          icon={Server}
          label="Memória do servidor"
          value={mem ? formatPct(mem.pct) : "—"}
          sub={mem && memFree !== null ? `livre ${formatBytes(memFree)} de ${formatBytes(mem.max)}` : undefined}
          tone={pctTone(mem?.pct ?? null)}
          pct={mem?.pct}
          trend={t((p) => pctOf(p.memoryUsed, p.memoryTotal))}
          formatDelta={pp}
        />
        <KpiCard
          icon={HardDrive}
          label="Disco"
          value={disk ? formatPct(disk.pct) : "—"}
          sub={disk && diskFree !== null ? `livre ${formatBytes(diskFree)} de ${formatBytes(disk.max)}` : undefined}
          tone={pctTone(disk?.pct ?? null)}
          pct={disk?.pct}
          trend={t((p) => pctOf(p.diskUsed, p.diskTotal))}
          formatDelta={pp}
          footer={<ProjectionNote projection={projection} />}
        />
        <KpiCard
          icon={Cpu}
          label="Threads"
          value={snapshot.threads.count !== null ? formatInt(snapshot.threads.count) : "—"}
          sub={snapshot.threads.peak !== null ? `pico ${formatInt(snapshot.threads.peak)} desde que o Fluig subiu` : undefined}
          trend={t((p) => p.threads)}
          formatDelta={(n) => formatInt(Math.round(n))}
        />
        <KpiCard
          icon={HeartPulse}
          label="healthCheck"
          value={snapshot.health ? `${formatInt(snapshot.health.durationMs)} ms` : "—"}
          sub={snapshot.health ? (snapshot.health.ok ? `respondeu ${snapshot.health.status ?? "OK"}` : "não respondeu como saudável") : undefined}
          tone={healthTone}
          trend={t((p) => p.healthMs)}
          formatDelta={(n) => `${formatInt(Math.round(n))} ms`}
        />
      </div>
    </div>
  );
}

/* ------------------------------ serviços ------------------------------ */

/**
 * Serviços de apoio, compactos: falhas em destaque (com o que afetam), os que operam em selos e os
 * não monitorados numa linha (o Fluig não tem esses serviços configurados; não é falha).
 */
export function ServicesSummary({ services, error }: { services: ServiceMonitor[]; error: string | null }) {
  if (services.length === 0) {
    if (!error) return null;
    return (
      <Panel title="Serviços de apoio" icon={Network}>
        <p className="text-sm text-muted">{error}</p>
      </Panel>
    );
  }
  const failing = services.filter((s) => s.status === "falha");
  const ok = services.filter((s) => s.status === "ok");
  const off = services.filter((s) => s.status === "nao-monitorado");
  const rate = (s: ServiceMonitor) => (s.successRate !== null ? s.successRate.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : null);
  return (
    <Panel
      title="Serviços de apoio"
      icon={Network}
      aside={
        <span className="flex items-center gap-3 text-xs">
          {failing.length > 0 && <span className="font-medium text-danger">{failing.length} em falha</span>}
          <span className="font-medium text-success">{ok.length} operando</span>
          {off.length > 0 && <span className="text-muted">{off.length} não monitorado(s)</span>}
        </span>
      }
    >
      {failing.length > 0 && (
        <ul className="space-y-2">
          {failing.map((s) => (
            <li key={s.key} className="flex items-start gap-3 rounded-lg border border-danger/30 bg-danger/10 p-3">
              <CircleX className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
              <div className="min-w-0 text-sm">
                <p className="font-medium">
                  {s.label} <span className="ml-1 text-xs font-normal text-danger">em falha{rate(s) !== null && ` · ${rate(s)}% de sucesso`}</span>
                </p>
                <p className="mt-0.5 text-xs text-muted">{s.effect}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {ok.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {ok.map((s) => {
            const r = rate(s);
            const partial = s.successRate !== null && s.successRate < 100;
            return (
              <li
                key={s.key}
                className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs", partial ? "bg-warning/12 text-foreground" : "bg-success/10 text-foreground")}
                title={r !== null ? `Sucesso nas verificações: ${r}%` : undefined}
              >
                <CircleCheck className={cn("size-3.5", partial ? "text-warning" : "text-success")} aria-hidden />
                {s.label}
                {partial && <span className="text-warning tabular-nums">{r}%</span>}
              </li>
            );
          })}
        </ul>
      )}
      {off.length > 0 && (
        <p className="flex items-start gap-1.5 text-xs text-muted">
          <CircleDashed className="mt-px size-3.5 shrink-0" aria-hidden />
          <span>
            Não monitorados: {off.map((s) => s.label).join(", ")}. O Fluig não tem esses serviços configurados; não é falha.
          </span>
        </p>
      )}
    </Panel>
  );
}
