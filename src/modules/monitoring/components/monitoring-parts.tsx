import {
  Clock,
  CircleCheck,
  Cpu,
  Database,
  HardDrive,
  OctagonAlert,
  Server,
  TriangleAlert,
  Users,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { Severity } from "@/modules/support/known-issues";
import type { Gauge, MonitoringAlert, MonitoringSnapshot, MonitoringStatus, PoolInfo } from "../analysis";
import { formatBytes, formatInt, formatPct, formatUptime } from "../format";

/* ------------------------------- cartão base ------------------------------- */

export function Panel({
  title,
  icon: Icon,
  aside,
  children,
}: {
  title: string;
  icon: LucideIcon;
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3 rounded-xl border border-border bg-surface p-4 shadow-sm shadow-black/5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Icon className="size-4 text-accent" aria-hidden />
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/* ---------------------------- faixa de situação ---------------------------- */

const STATUS_STYLE: Record<MonitoringStatus, { box: string; icon: LucideIcon; iconClass: string; title: string }> = {
  ok: { box: "border-success/40 bg-success/10", icon: CircleCheck, iconClass: "text-success", title: "Ambiente saudável" },
  atencao: { box: "border-warning/40 bg-warning/10", icon: TriangleAlert, iconClass: "text-warning", title: "Requer atenção" },
  critico: { box: "border-danger/40 bg-danger/10", icon: OctagonAlert, iconClass: "text-danger", title: "Situação crítica" },
};

export function StatusBanner({ snapshot }: { snapshot: MonitoringSnapshot }) {
  const style = STATUS_STYLE[snapshot.status];
  const Icon = style.icon;
  const n = snapshot.alerts.length;
  return (
    <div role="status" className={cn("flex items-center gap-3 rounded-xl border p-4", style.box)}>
      <Icon className={cn("size-8 shrink-0", style.iconClass)} aria-hidden />
      <div className="min-w-0">
        <p className="text-base font-semibold">{style.title}</p>
        <p className="text-sm text-muted">
          {n === 0 ? "Nenhum alerta pelas regras atuais." : `${n} ${n === 1 ? "alerta encontrado" : "alertas encontrados"} pelas regras atuais.`}
        </p>
      </div>
    </div>
  );
}

/* ---------------------------------- KPIs ---------------------------------- */

function Kpi({ icon: Icon, label, value, hint }: { icon: LucideIcon; label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4 shadow-sm shadow-black/5">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted">{label}</p>
        <span className="grid size-8 place-items-center rounded-lg bg-accent/10 text-accent">
          <Icon className="size-4" aria-hidden />
        </span>
      </div>
      <p className="mt-1 truncate text-2xl font-semibold tabular-nums" title={value}>{value}</p>
      <p className="truncate text-xs text-muted" title={hint}>{hint ?? " "}</p>
    </div>
  );
}

export function KpiGrid({ snapshot }: { snapshot: MonitoringSnapshot }) {
  const { connectedUsers, runtime, threads, database } = snapshot;
  const dbLabel = database.name ?? "—";
  const dbHint = database.version ? database.version.replace(/ - Production$/i, "") : undefined;
  return (
    <div className="grid gap-4 @md/main:grid-cols-2 @5xl/main:grid-cols-4">
      <Kpi icon={Users} label="Usuários conectados" value={connectedUsers !== null ? formatInt(connectedUsers) : "—"} />
      <Kpi
        icon={Clock}
        label="Serviço ativo há"
        value={runtime.uptimeMs !== null ? formatUptime(runtime.uptimeMs) : "—"}
        hint={runtime.startedAt ? `desde ${new Date(runtime.startedAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}` : undefined}
      />
      <Kpi
        icon={Cpu}
        label="Threads"
        value={threads.count !== null ? formatInt(threads.count) : "—"}
        hint={threads.peak !== null ? `pico ${formatInt(threads.peak)}${threads.daemon !== null ? ` · ${formatInt(threads.daemon)} daemon` : ""}` : undefined}
      />
      <Kpi icon={Database} label="Banco de dados" value={dbLabel} hint={dbHint} />
    </div>
  );
}

/* -------------------------------- medidores -------------------------------- */

/** Mesma régua dos alertas: 80% atenção, 90% crítico. */
function gaugeColor(pct: number) {
  if (pct >= 90) return "bg-danger";
  if (pct >= 80) return "bg-warning";
  return "bg-accent";
}

export function GaugeCard({ gauge }: { gauge: Gauge }) {
  const pct = Math.round(gauge.pct);
  return (
    <div className="rounded-xl border border-border bg-surface p-4 shadow-sm shadow-black/5">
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
        className="mt-2 h-2.5 overflow-hidden rounded-full bg-surface-2"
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
  if (gauges.length === 0) return null;
  return (
    <div className="grid gap-4 @md/main:grid-cols-2 @5xl/main:grid-cols-3">
      {gauges.map((g) => (
        <GaugeCard key={g.id} gauge={g} />
      ))}
    </div>
  );
}

/* --------------------------------- alertas --------------------------------- */

const SEVERITY_STYLE: Record<Severity, string> = {
  alta: "border-danger/40 bg-danger/10 text-danger",
  media: "border-warning/40 bg-warning/10 text-warning",
  baixa: "border-border bg-surface-2 text-muted",
};
const SEVERITY_LABEL: Record<Severity, string> = { alta: "Alta", media: "Média", baixa: "Baixa" };

export function AlertsPanel({ alerts }: { alerts: MonitoringAlert[] }) {
  return (
    <Panel title={`Alertas (${alerts.length})`} icon={TriangleAlert}>
      {alerts.length === 0 ? (
        <p className="text-sm text-muted">
          Nada fora do esperado nas regras atuais (memória da JVM, disco, logs, pools de conexão e banco).
        </p>
      ) : (
        <ul className="space-y-2">
          {alerts.map((a) => (
            <li key={a.id} className="rounded-lg border border-border bg-surface-2 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className={cn("rounded border px-1.5 py-0.5 text-[11px] font-medium", SEVERITY_STYLE[a.severity])}>
                  {SEVERITY_LABEL[a.severity]}
                </span>
                <span className="text-sm font-medium">{a.title}</span>
              </div>
              <p className="mt-1.5 text-sm text-muted">{a.detail}</p>
            </li>
          ))}
        </ul>
      )}
    </Panel>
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
        <p className="rounded-lg border border-warning/40 bg-warning/10 p-2.5 text-xs">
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

/* -------------------------------- servidor -------------------------------- */

function Row({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-border py-1.5 last:border-b-0">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="min-w-0 truncate text-right text-sm tabular-nums" title={value ?? undefined}>{value ?? "—"}</dd>
    </div>
  );
}

export function ServerPanel({ snapshot }: { snapshot: MonitoringSnapshot }) {
  const { os, database, runtime } = snapshot;
  const bytes = (n: number | null) => (n === null ? null : formatBytes(n));
  return (
    <div className="grid gap-4 @2xl/main:grid-cols-2">
      <Panel title="Servidor" icon={Server}>
        <dl>
          <Row label="Núcleos / arquitetura" value={os.cores !== null ? `${os.cores}${os.arch ? ` · ${os.arch}` : ""}` : os.arch} />
          <Row label="Memória (livre / total)" value={os.memFree !== null && os.memTotal !== null ? `${formatBytes(os.memFree)} / ${formatBytes(os.memTotal)}` : null} />
          <Row label="Disco (livre / total)" value={os.diskFree !== null && os.diskTotal !== null ? `${formatBytes(os.diskFree)} / ${formatBytes(os.diskTotal)}` : null} />
          <Row label="Diretório de logs" value={bytes(os.logSize)} />
          <Row label="Diretório temporário" value={bytes(os.tempSize)} />
          <Row label="Heap máximo (JVM)" value={bytes(os.heapMax)} />
          <Row label="Servidor ligado há" value={runtime.systemUptimeSec !== null ? formatUptime(runtime.systemUptimeSec * 1000) : null} />
        </dl>
      </Panel>
      <Panel title="Banco de dados" icon={HardDrive}>
        <dl>
          <Row label="Produto" value={database.name} />
          <Row label="Versão" value={database.version} />
          <Row label="Driver JDBC" value={database.driver ? `${database.driver}${database.driverVersion ? ` ${database.driverVersion}` : ""}` : null} />
          <Row label="Tamanho" value={database.sizeError ? "indisponível" : null} />
        </dl>
        {database.sizeError && (
          <p className="text-xs text-muted">O monitor retornou: {database.sizeError.replace(/\s+/g, " ")}</p>
        )}
      </Panel>
    </div>
  );
}
