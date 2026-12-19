import { Clock, Cpu, HardDrive, MemoryStick, Server, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Gauge, MonitoringSnapshot } from "../analysis";
import { formatBytes, formatPct, formatUptime } from "../format";
import { pctTone } from "../overview";

const GAUGE_ICON: Record<Gauge["id"], LucideIcon> = {
  "old-gen": MemoryStick,
  heap: MemoryStick,
  metaspace: MemoryStick,
  "server-memory": Server,
  disk: HardDrive,
};
const TONE = {
  ok: { bar: "bg-accent", text: "text-foreground", label: "normal", badge: "bg-success/12 text-success" },
  warning: { bar: "bg-warning", text: "text-warning", label: "atenção", badge: "bg-warning/15 text-warning" },
  danger: { bar: "bg-danger", text: "text-danger", label: "crítico", badge: "bg-danger/15 text-danger" },
} as const;

/** Medidor: uso atual, barra com as marcas de 80% (atenção) e 90% (crítico) e, se houver, o pico desde o início. */
function GaugeCard({ gauge }: { gauge: Gauge }) {
  const level = pctTone(gauge.pct);
  const tone = TONE[level];
  const Icon = GAUGE_ICON[gauge.id];
  const peakPct = gauge.peak && gauge.max > 0 ? (gauge.peak / gauge.max) * 100 : null;
  return (
    <div className="flex flex-col rounded-xl bg-surface p-4 shadow-sm animate-fade-in">
      <div className="flex items-center justify-between gap-2">
        <p className="flex min-w-0 items-center gap-1.5 text-sm text-muted">
          <Icon className="size-4 shrink-0" aria-hidden />
          <span className="truncate">{gauge.label}</span>
        </p>
        {level !== "ok" && <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium", tone.badge)}>{tone.label}</span>}
      </div>
      <p className={cn("mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums", tone.text)}>{formatPct(gauge.pct)}</p>
      <div
        role="meter"
        aria-label={gauge.label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(gauge.pct)}
        className="relative mt-3 h-2 rounded-full bg-surface-2"
      >
        <div className={cn("h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none", tone.bar)} style={{ width: `${Math.max(2, Math.min(100, gauge.pct))}%` }} />
        {peakPct !== null && peakPct > gauge.pct + 1 && (
          <span className="absolute -top-1 h-4 w-0.5 rounded bg-foreground/50" style={{ left: `${Math.min(100, peakPct)}%` }} title={`Pico desde o início: ${formatPct(peakPct)}`} aria-hidden />
        )}
        <span className="absolute -top-0.5 h-3 w-px bg-warning/70" style={{ left: "80%" }} aria-hidden />
        <span className="absolute -top-0.5 h-3 w-px bg-danger/70" style={{ left: "90%" }} aria-hidden />
      </div>
      <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted tabular-nums">
        <span>
          {formatBytes(gauge.used)} de {formatBytes(gauge.max)}
        </span>
        {peakPct !== null && <span title="Maior uso desde que a JVM subiu">pico {formatPct(peakPct)}</span>}
      </div>
    </div>
  );
}

export function GaugeGrid({ gauges }: { gauges: Gauge[] }) {
  if (gauges.length === 0) return <p className="text-sm text-muted">O relatório não trouxe medidores de memória ou disco.</p>;
  return (
    <div className="space-y-2">
      <div className="grid gap-3 @md/main:grid-cols-2 @3xl/main:grid-cols-3 @6xl/main:grid-cols-5">
        {gauges.map((g) => (
          <GaugeCard key={g.id} gauge={g} />
        ))}
      </div>
      <p className="flex items-center gap-3 text-[11px] text-muted">
        <span className="inline-flex items-center gap-1">
          <span className="h-3 w-px bg-warning/70" aria-hidden /> 80% atenção
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-3 w-px bg-danger/70" aria-hidden /> 90% crítico
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-3 w-0.5 rounded bg-foreground/50" aria-hidden /> pico desde o início
        </span>
      </p>
    </div>
  );
}

function Row({ label, value, mono }: { label: string; value: string | null; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-border/60 py-2 last:border-b-0">
      <dt className="shrink-0 text-sm text-muted">{label}</dt>
      <dd className={cn("min-w-0 truncate text-right text-sm font-medium tabular-nums", mono && "font-mono text-xs")} title={value ?? undefined}>
        {value ?? "—"}
      </dd>
    </div>
  );
}

function InfoCard({ title, icon: Icon, children }: { title: string; icon: LucideIcon; children: React.ReactNode }) {
  return (
    <section className="rounded-xl bg-surface p-5 shadow-[var(--elevation-panel)]">
      <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold">
        <span className="grid size-7 place-items-center rounded-lg bg-accent/12 text-accent">
          <Icon className="size-4" aria-hidden />
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

/**
 * Dados do servidor agrupados pelo que se procura: hardware (o que a máquina tem), JVM (como o
 * Fluig está configurado e usando) e disponibilidade (há quanto tempo está no ar e qual nó).
 */
export function ServerInfoPanel({ snapshot }: { snapshot: MonitoringSnapshot }) {
  const { os, runtime, jvm } = snapshot;
  const bytes = (n: number | null) => (n === null ? null : formatBytes(n));
  const dt = (ms: number | null) => (ms === null ? null : new Date(ms).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }));
  return (
    <div className="grid gap-4 @4xl/main:grid-cols-3">
      <InfoCard title="Hardware" icon={Cpu}>
        <dl>
          <Row label="Núcleos" value={os.cores !== null ? String(os.cores) : null} />
          <Row label="Arquitetura" value={os.arch} />
          <Row label="Memória total" value={bytes(os.memTotal)} />
          <Row label="Disco total" value={bytes(os.diskTotal)} />
        </dl>
        {os.fileSystems.length > 0 && (
          <div className="mt-3 space-y-2">
            <p className="text-[11px] font-medium tracking-wide text-muted uppercase">Partições</p>
            {os.fileSystems.map((fs) => {
              const usedPct = fs.total > 0 ? ((fs.total - fs.free) / fs.total) * 100 : 0;
              return (
                <div key={fs.path} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono text-muted" title={fs.path}>{fs.path}</span>
                    <span className="shrink-0 tabular-nums text-muted">
                      {formatBytes(fs.total - fs.free)} / {formatBytes(fs.total)}
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                    <div className={cn("h-full rounded-full", TONE[pctTone(usedPct)].bar)} style={{ width: `${Math.max(2, usedPct)}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </InfoCard>
      <InfoCard title="JVM" icon={MemoryStick}>
        <dl>
          <Row label="Heap máximo (-Xmx)" value={bytes(os.heapMax)} />
          <Row label="Heap em uso" value={bytes(jvm.heapUsed)} />
          <Row label="Non-heap em uso" value={bytes(jvm.nonHeapUsed)} />
          <Row label="Diretório de logs" value={bytes(os.logSize)} />
          <Row label="Diretório temporário" value={bytes(os.tempSize)} />
          {snapshot.externalConverter !== null && (
            <Row label="Conversor de documentos" value={snapshot.externalConverter === "ok" ? "ativo" : "indisponível"} />
          )}
        </dl>
      </InfoCard>
      <InfoCard title="Disponibilidade" icon={Clock}>
        <dl>
          <Row label="Fluig no ar há" value={runtime.uptimeMs !== null ? formatUptime(runtime.uptimeMs) : null} />
          <Row label="Fluig iniciado em" value={dt(runtime.startedAt)} />
          <Row label="Servidor ligado há" value={runtime.systemUptimeSec !== null ? formatUptime(runtime.systemUptimeSec * 1000) : null} />
          <Row label="Nó desta coleta" value={snapshot.clusterNode ?? "instância única"} mono={!!snapshot.clusterNode} />
        </dl>
      </InfoCard>
    </div>
  );
}
