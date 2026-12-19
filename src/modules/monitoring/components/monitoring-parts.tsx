import { CircleCheck, Info, KeyRound, OctagonAlert, TriangleAlert, type LucideIcon } from "lucide-react";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { Panel } from "@/components/ui/panel";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { Severity } from "@/modules/support/known-issues";
import type { HealthProbe, LicenseItem, MonitoringAlert } from "../analysis";
import { formatInt } from "../format";
import { AlertList } from "./alert-list";

const SEVERITY_ICON: Record<Severity, LucideIcon> = { alta: OctagonAlert, media: TriangleAlert, baixa: Info };
const SEVERITY_TEXT: Record<Severity, string> = { alta: "text-danger", media: "text-warning", baixa: "text-muted" };
const SEVERITY_LABEL: Record<Severity, string> = { alta: "Alta", media: "Média", baixa: "Baixa" };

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

/** Mesma régua dos alertas: 80% atenção, 90% crítico. */
function gaugeColor(pct: number) {
  if (pct >= 90) return "bg-danger";
  if (pct >= 80) return "bg-warning";
  return "bg-accent";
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
