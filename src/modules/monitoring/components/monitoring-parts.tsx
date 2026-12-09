import {
  ArrowDown,
  ArrowUp,
  CircleCheck,
  Cpu,
  Database,
  HardDrive,
  HeartPulse,
  Info,
  KeyRound,
  MemoryStick,
  OctagonAlert,
  Server,
  TriangleAlert,
  Users,
  type LucideIcon,
} from "lucide-react";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { Panel } from "@/components/ui/panel";
import { Skeleton } from "@/components/ui/skeleton";
import { Sparkline } from "@/components/ui/sparkline";
import { cn } from "@/lib/utils";
import type { Severity } from "@/modules/support/known-issues";
import type {
  Gauge,
  HealthProbe,
  LicenseItem,
  MonitoringAlert,
  MonitoringSnapshot,
  MonitoringStatus,
  PoolInfo,
} from "../analysis";
import { formatBytes, formatInt, formatPct, formatUptime } from "../format";
import { AlertList } from "./alert-list";

/** Séries curtas (últimas coletas) para sparklines e variação. */
export type Series = { users: number[]; oldGen: number[]; threads: number[]; health: number[] };

/* ---------------------------- situação e healthCheck ---------------------------- */

const STATUS_STYLE: Record<MonitoringStatus, { box: string; icon: LucideIcon; iconClass: string; title: string }> = {
  ok: { box: "border-success/30 bg-success/10", icon: CircleCheck, iconClass: "text-success", title: "Ambiente saudável" },
  atencao: { box: "border-warning-line bg-warning-soft", icon: TriangleAlert, iconClass: "text-warning", title: "Requer atenção" },
  critico: { box: "border-danger/30 bg-danger/10", icon: OctagonAlert, iconClass: "text-danger", title: "Situação crítica" },
};

const SEVERITY_ICON: Record<Severity, LucideIcon> = { alta: OctagonAlert, media: TriangleAlert, baixa: Info };
const SEVERITY_TEXT: Record<Severity, string> = { alta: "text-danger", media: "text-warning", baixa: "text-muted" };
const SEVERITY_LABEL: Record<Severity, string> = { alta: "Alta", media: "Média", baixa: "Baixa" };

export function StatusBanner({ snapshot }: { snapshot: MonitoringSnapshot }) {
  const style = STATUS_STYLE[snapshot.status];
  const Icon = style.icon;
  // Os alertas já vêm do mais grave ao menos grave: o primeiro resume a situação. As contagens por
  // severidade ficam só no painel "Precisa de atenção", logo abaixo.
  const [top, ...rest] = snapshot.alerts;

  return (
    <div role="status" className={cn("flex items-center gap-3 rounded-xl border px-4 py-3 animate-fade-in", style.box)}>
      <Icon className={cn("size-6 shrink-0", style.iconClass)} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{style.title}</p>
        <p className="truncate text-sm text-muted">
          {!top ? "Nenhum alerta pelas regras atuais." : rest.length > 0 ? `${top.title} · e mais ${rest.length}` : top.title}
        </p>
      </div>
    </div>
  );
}

/** Pílula do healthCheck: ponto pulsante + latência. Texto sempre presente (não depende só da cor). */
export function HealthPill({ health }: { health: HealthProbe | null }) {
  if (!health) return null;
  const up = health.ok;
  return (
    <span
      title={up ? "GET /healthCheck respondeu 200" : "GET /healthCheck não respondeu como saudável"}
      className={cn(
        "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium",
        up ? "border-success/30 bg-success/10 text-success" : "border-danger/30 bg-danger/10 text-danger",
      )}
    >
      <span aria-hidden className={cn("size-2 rounded-full bg-current", up && "animate-pulse-dot")} />
      {up ? "Online" : "Fora do ar"}
      <span className="font-normal text-muted tabular-nums">
        {health.status !== null ? `HTTP ${health.status} · ` : ""}
        {formatInt(health.durationMs)} ms
      </span>
    </span>
  );
}

/* ---------------------------------- KPIs ---------------------------------- */

function Delta({ series, unit = "" }: { series: number[]; unit?: string }) {
  if (series.length < 2) return null;
  const d = series[series.length - 1] - series[series.length - 2];
  if (d === 0) return <span className="text-xs text-muted">sem variação</span>;
  const Icon = d > 0 ? ArrowUp : ArrowDown;
  return (
    <span className="inline-flex items-center gap-0.5 text-xs text-muted tabular-nums">
      <Icon className="size-3" aria-hidden />
      {formatInt(Math.abs(Math.round(d * 10) / 10))}
      {unit} vs. coleta anterior
    </span>
  );
}

function Kpi({
  icon: Icon,
  label,
  value,
  hint,
  series,
  unit,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  hint?: string;
  series?: number[];
  unit?: string;
}) {
  return (
    <div className="group rounded-xl bg-surface p-4 shadow-sm transition-colors duration-150 hover:border-accent/40 animate-fade-in">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-1.5 text-sm text-muted">
          <Icon className="size-4" aria-hidden />
          {label}
        </p>
        {series && <Sparkline values={series} className="text-accent" width={72} height={24} />}
      </div>
      <p className="mt-1.5 truncate text-2xl font-semibold tabular-nums" title={value}>{value}</p>
      <div className="min-h-4 truncate text-xs text-muted" title={hint}>
        {series && series.length >= 2 ? <Delta series={series} unit={unit} /> : (hint ?? " ")}
      </div>
    </div>
  );
}

export function KpiGrid({ snapshot, series }: { snapshot: MonitoringSnapshot; series: Series }) {
  const { connectedUsers, threads, health } = snapshot;
  const oldGen = snapshot.gauges.find((g) => g.id === "old-gen") ?? snapshot.gauges.find((g) => g.id === "heap");
  return (
    <div className="grid gap-3 @md/main:grid-cols-2 @5xl/main:grid-cols-4">
      <Kpi icon={Users} label="Usuários conectados" value={connectedUsers !== null ? formatInt(connectedUsers) : "—"} series={series.users} />
      <Kpi
        icon={MemoryStick}
        label={oldGen?.label ?? "Heap"}
        value={oldGen ? formatPct(oldGen.pct) : "—"}
        hint={oldGen ? `${formatBytes(oldGen.used)} de ${formatBytes(oldGen.max)}` : undefined}
        series={series.oldGen}
        unit=" p.p."
      />
      <Kpi
        icon={Cpu}
        label="Threads"
        value={threads.count !== null ? formatInt(threads.count) : "—"}
        hint={threads.peak !== null ? `pico ${formatInt(threads.peak)}` : undefined}
        series={series.threads}
      />
      <Kpi
        icon={HeartPulse}
        label="healthCheck"
        value={health ? `${formatInt(health.durationMs)} ms` : "—"}
        hint={health ? (health.ok ? "respondeu 200" : "falhou") : undefined}
        series={series.health}
        unit=" ms"
      />
    </div>
  );
}

/* -------------------------------- atenção -------------------------------- */

export function AttentionPanel({ alerts }: { alerts: MonitoringAlert[] }) {
  const counts = (["alta", "media", "baixa"] as Severity[])
    .map((s) => ({ s, n: alerts.filter((a) => a.severity === s).length }))
    .filter((c) => c.n > 0);
  return (
    <CollapsiblePanel
      title="Precisa de atenção"
      icon={TriangleAlert}
      // Abre sozinho só quando há algo grave; o resto fica resumido no cabeçalho.
      defaultOpen={alerts.some((a) => a.severity === "alta")}
      aside={
        counts.length === 0 ? (
          <span className="text-xs font-medium text-success">Nada fora do esperado</span>
        ) : (
          <span className="flex items-center gap-2 text-xs">
            {counts.map(({ s, n }) => (
              <span key={s} className={cn("font-medium", SEVERITY_TEXT[s])}>
                {n} {SEVERITY_LABEL[s].toLowerCase()}
              </span>
            ))}
          </span>
        )
      }
    >
      {alerts.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-muted">
          <CircleCheck className="size-4 text-success" aria-hidden />
          Nada fora do esperado em memória, disco, logs, pools, licenças e healthCheck.
        </p>
      ) : (
        <AlertList alerts={alerts} icon={SEVERITY_ICON} text={SEVERITY_TEXT} label={SEVERITY_LABEL} />
      )}
    </CollapsiblePanel>
  );
}

/* -------------------------------- medidores -------------------------------- */

/** Mesma régua dos alertas: 80% atenção, 90% crítico. */
function gaugeColor(pct: number) {
  if (pct >= 90) return "bg-danger";
  if (pct >= 80) return "bg-warning";
  return "bg-accent";
}

function GaugeCard({ gauge }: { gauge: Gauge }) {
  const pct = Math.round(gauge.pct);
  return (
    <div className="rounded-xl bg-surface p-4 shadow-sm animate-fade-in">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm text-muted">{gauge.label}</p>
        <p className="text-lg font-semibold tabular-nums">{formatPct(gauge.pct)}</p>
      </div>
      <div
        role="meter"
        aria-label={gauge.label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2"
      >
        <div
          className={cn("h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none", gaugeColor(gauge.pct))}
          style={{ width: `${Math.max(2, pct)}%` }}
        />
      </div>
      <p className="mt-2 text-xs text-muted tabular-nums">
        {formatBytes(gauge.used)} de {formatBytes(gauge.max)}
      </p>
    </div>
  );
}

export function GaugeGrid({ gauges }: { gauges: Gauge[] }) {
  if (gauges.length === 0) return <p className="text-sm text-muted">O relatório não trouxe medidores de memória ou disco.</p>;
  return (
    <div className="grid gap-3 @md/main:grid-cols-2 @5xl/main:grid-cols-3">
      {gauges.map((g) => (
        <GaugeCard key={g.id} gauge={g} />
      ))}
    </div>
  );
}

/* --------------------------------- pools --------------------------------- */

const th = "py-1.5 pr-4 font-medium";
const td = "py-2 pr-4 tabular-nums";

export function PoolsPanel({ pools, statsOff }: { pools: PoolInfo[]; statsOff: boolean }) {
  if (pools.length === 0) return null;
  const cell = (n: number | null) => (n === null ? "—" : formatInt(n));
  return (
    <Panel title="Pools de conexão" icon={Database}>
      {statsOff && (
        <p className="flex gap-2 rounded-lg border border-warning-line bg-warning-soft p-2.5 text-xs">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden />
          Todas as contagens vieram zeradas: provavelmente a estatística de pool está desligada no datasource, então estes
          números não indicam ociosidade.
        </p>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-muted">
            <tr>
              <th className={th}>Datasource</th>
              <th className={th}>Mín / Máx</th>
              <th className={th}>Ativas</th>
              <th className={th}>Criadas</th>
              <th className={th}>Pico</th>
              <th className={th}>Disponíveis</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {pools.map((p) => (
              <tr key={p.name}>
                <td className="py-2 pr-4 font-mono text-xs">{p.name}</td>
                <td className={td}>{cell(p.minPoolSize)} / {cell(p.maxPoolSize)}</td>
                <td className={td}>{cell(p.active)}</td>
                <td className={td}>{cell(p.created)}</td>
                <td className={td}>{cell(p.maxUsed)}</td>
                <td className={td}>{cell(p.available)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

/* -------------------------------- licenças -------------------------------- */

export function LicensesPanel({ licenses, error }: { licenses: LicenseItem[]; error: string | null }) {
  return (
    <Panel title="Licenças e usuários" icon={KeyRound}>
      {licenses.length === 0 ? (
        <p className="text-sm text-muted">{error ?? "A API de licenças não retornou dados para este ambiente."}</p>
      ) : (
        <ul className="space-y-3">
          {licenses.map((l, i) => {
            const total = l.total ?? 0;
            const active = l.activeUsers ?? 0;
            const over = l.remaining !== null && l.remaining < 0;
            const pct = total > 0 ? Math.min(100, (active / total) * 100) : over ? 100 : 0;
            return (
              <li key={l.tenantId ?? i} className="rounded-lg bg-surface-2 p-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm font-medium">Tenant {l.tenantId ?? "?"}</p>
                  <p className="text-xs text-muted tabular-nums">
                    {formatInt(active)} ativos · {formatInt(total)} licenças ·{" "}
                    <span className={cn(over && "font-medium text-warning")}>
                      {over ? `excedente de ${formatInt(-(l.remaining ?? 0))}` : `${formatInt(l.remaining ?? 0)} restantes`}
                    </span>
                  </p>
                </div>
                <div
                  role="meter"
                  aria-label={`Uso de licenças do tenant ${l.tenantId ?? "?"}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(pct)}
                  className="mt-2 h-2 overflow-hidden rounded-full bg-surface"
                >
                  <div className={cn("h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none", over ? "bg-warning" : gaugeColor(pct))} style={{ width: `${Math.max(2, pct)}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-xs text-muted">Fonte: GET /license/api/v1/licenses (somente leitura).</p>
    </Panel>
  );
}

/* -------------------------------- servidor -------------------------------- */

function Row({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-border py-1.5 last:border-b-0">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="min-w-0 truncate text-right text-sm tabular-nums" title={value ?? undefined}>{value ?? "—"}</dd>
    </div>
  );
}

export function ServerInfoPanel({ snapshot }: { snapshot: MonitoringSnapshot }) {
  const { os, runtime } = snapshot;
  const bytes = (n: number | null) => (n === null ? null : formatBytes(n));
  return (
    <Panel title="Servidor" icon={Server}>
      <dl>
        <Row label="Núcleos / arquitetura" value={os.cores !== null ? `${os.cores}${os.arch ? ` · ${os.arch}` : ""}` : os.arch} />
        <Row label="Memória (livre / total)" value={os.memFree !== null && os.memTotal !== null ? `${formatBytes(os.memFree)} / ${formatBytes(os.memTotal)}` : null} />
        <Row label="Disco (livre / total)" value={os.diskFree !== null && os.diskTotal !== null ? `${formatBytes(os.diskFree)} / ${formatBytes(os.diskTotal)}` : null} />
        <Row label="Diretório de logs" value={bytes(os.logSize)} />
        <Row label="Diretório temporário" value={bytes(os.tempSize)} />
        <Row label="Heap máximo (JVM)" value={bytes(os.heapMax)} />
        <Row
          label="Heap / non-heap em uso"
          value={
            snapshot.jvm.heapUsed !== null || snapshot.jvm.nonHeapUsed !== null
              ? `${bytes(snapshot.jvm.heapUsed) ?? "—"} / ${bytes(snapshot.jvm.nonHeapUsed) ?? "—"}`
              : null
          }
        />
        <Row
          label="Fluig iniciado em"
          value={runtime.startedAt !== null ? new Date(runtime.startedAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : null}
        />
        <Row label="Serviço ativo há" value={runtime.uptimeMs !== null ? formatUptime(runtime.uptimeMs) : null} />
        <Row label="Nó do cluster (desta coleta)" value={snapshot.clusterNode ?? "instância única ou não informado"} />
        <Row label="Servidor ligado há" value={runtime.systemUptimeSec !== null ? formatUptime(runtime.systemUptimeSec * 1000) : null} />
        {snapshot.externalConverter !== null && (
          <Row
            label="Conversor de documentos"
            value={snapshot.externalConverter === "ok" ? "ativo" : "indisponível (EXTERNAL_CONVERTER: FAILURE)"}
          />
        )}
      </dl>
      {snapshot.os.fileSystems.length > 0 && (
        <div className="mt-3 space-y-1">
          <p className="text-xs font-medium text-muted">Partições de disco</p>
          {snapshot.os.fileSystems.map((fs) => {
            const usedPct = fs.total > 0 ? Math.round(((fs.total - fs.free) / fs.total) * 100) : 0;
            return (
              <div key={fs.path} className="flex items-center gap-2 text-xs">
                <span className="w-32 shrink-0 truncate font-mono text-muted" title={fs.path}>{fs.path}</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                  <div
                    className={cn("h-full rounded-full", usedPct >= 90 ? "bg-danger" : usedPct >= 75 ? "bg-warning" : "bg-success")}
                    style={{ width: `${usedPct}%` }}
                  />
                </div>
                <span className="w-24 shrink-0 text-right tabular-nums text-muted">
                  {formatBytes(fs.total - fs.free)} / {formatBytes(fs.total)}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </Panel>
  );
}

export function DatabasePanel({ snapshot }: { snapshot: MonitoringSnapshot }) {
  const { database } = snapshot;
  return (
    <Panel title="Banco de dados" icon={HardDrive}>
      <dl>
        <Row label="Produto" value={database.name} />
        <Row label="Versão" value={database.version} />
        <Row label="Driver JDBC" value={database.driver ? `${database.driver}${database.driverVersion ? ` ${database.driverVersion}` : ""}` : null} />
        <Row label="Tamanho" value={database.sizeError ? "indisponível" : null} />
        {database.traffic && (
          <Row
            label="Tráfego de rede (banco)"
            value={
              database.traffic.sent !== null || database.traffic.received !== null
                ? `↑ ${database.traffic.sent !== null ? formatBytes(database.traffic.sent) : "—"}  ↓ ${database.traffic.received !== null ? formatBytes(database.traffic.received) : "—"}`
                : null
            }
          />
        )}
        {database.cacheConfig && (
          <Row
            label="Configuração de cache"
            value={database.cacheConfig}
          />
        )}
      </dl>
      {database.sizeError && <p className="text-xs text-muted">O monitor retornou: {database.sizeError.replace(/\s+/g, " ")}</p>}
    </Panel>
  );
}

/* -------------------------------- esqueleto -------------------------------- */

/** Esqueleto da primeira coleta: reserva o espaço do layout final (sem saltos). */
export function MonitoringSkeleton() {
  return (
    <div role="status" aria-label="Coletando o relatório do ambiente" className="space-y-4">
      <Skeleton className="h-[76px] rounded-xl" />
      <div className="grid gap-3 @md/main:grid-cols-2 @5xl/main:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[112px] rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-40 rounded-xl" />
    </div>
  );
}
