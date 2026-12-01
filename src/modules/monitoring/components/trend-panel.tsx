import { HardDrive, History, TrendingUp } from "lucide-react";
import { Panel } from "@/components/ui/panel";
import { Sparkline } from "@/components/ui/sparkline";
import { cn } from "@/lib/utils";
import type { TrendResult } from "../history";
import { projectDiskFull, type TrendPoint } from "../trend";
import { formatBytes } from "../format";

const pct = (used: number | null, max: number | null) => (used !== null && max !== null && max > 0 ? (used / max) * 100 : null);

function series(points: TrendPoint[], get: (p: TrendPoint) => number | null): number[] {
  return points.map(get).filter((v): v is number => v !== null);
}

function Metric({ label, values, format, tone = "text-accent" }: { label: string; values: number[]; format: (v: number) => string; tone?: string }) {
  if (values.length === 0) return null;
  const first = values[0];
  const last = values[values.length - 1];
  const delta = last - first;
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-border bg-surface-2 p-3">
      <span className="text-xs text-muted">{label}</span>
      <span className="flex items-end justify-between gap-2">
        <span className="text-lg font-semibold tabular-nums">{format(last)}</span>
        <Sparkline values={values} className={tone} />
      </span>
      {values.length > 1 && (
        <span className="text-[11px] text-muted">
          {delta === 0 ? "sem variação" : `${delta > 0 ? "+" : "−"}${format(Math.abs(delta))} no período`}
        </span>
      )}
    </div>
  );
}

const DAY_MS = 86_400_000;

/**
 * Tendência das coletas guardadas (até 30 dias) e projeção de quando o disco enche. Ajuda a
 * antecipar o problema mais comum relatado pelo suporte: disco cheio sem aviso.
 */
export function TrendPanel({ trend }: { trend: TrendResult }) {
  if (!trend.available) {
    return (
      <Panel title="Tendência" icon={History}>
        <p className="text-sm text-muted">{trend.reason}</p>
      </Panel>
    );
  }
  const points = trend.points;
  const span = points.length > 1 ? points[points.length - 1].at - points[0].at : 0;
  const days = span / DAY_MS;
  const periodLabel =
    points.length <= 1 ? "primeira coleta" : days >= 1 ? `${days.toFixed(days >= 10 ? 0 : 1)} dias` : `${Math.max(1, Math.round(span / 3_600_000))} h`;
  const projection = projectDiskFull(points);

  return (
    <Panel
      title="Tendência"
      icon={History}
      aside={<span className="text-xs text-muted">{points.length} coleta(s) · {periodLabel}</span>}
    >
      <div
        className={cn(
          "flex items-start gap-3 rounded-lg border p-3",
          projection.kind === "enche" && projection.days < 30
            ? "border-danger/40 bg-danger/10"
            : projection.kind === "enche"
              ? "border-warning/40 bg-warning/10"
              : "border-border bg-surface-2",
        )}
      >
        <HardDrive
          className={cn(
            "mt-0.5 size-4 shrink-0",
            projection.kind === "enche" ? (projection.days < 30 ? "text-danger" : "text-warning") : "text-success",
          )}
          aria-hidden
        />
        <div className="text-sm">
          {projection.kind === "enche" && (
            <>
              <p className="font-medium">
                Disco pode encher em cerca de {projection.days < 1 ? "menos de 1 dia" : `${Math.round(projection.days)} dias`}
              </p>
              <p className="text-muted">
                Crescimento médio de {formatBytes(projection.growthPerDay)} por dia nas coletas guardadas. É uma estimativa
                linear: rotação de logs, limpezas e picos mudam a curva.
              </p>
            </>
          )}
          {projection.kind === "estavel" && (
            <p>
              <span className="font-medium">Uso de disco estável.</span>{" "}
              <span className="text-muted">Sem crescimento relevante no período guardado.</span>
            </p>
          )}
          {projection.kind === "insuficiente" && (
            <p className="text-muted">
              Projeção de disco ainda indisponível: {projection.reason} Cada coleta (até uma a cada 15 minutos) e a rotina
              diária alimentam o histórico.
            </p>
          )}
        </div>
      </div>

      <div className="grid gap-3 @xl/main:grid-cols-2 @5xl/main:grid-cols-4">
        <Metric label="Disco usado" values={series(points, (p) => pct(p.diskUsed, p.diskTotal))} format={(v) => `${v.toFixed(1)}%`} tone="text-warning" />
        <Metric label="Diretório de logs" values={series(points, (p) => p.logSize)} format={(v) => formatBytes(v)} />
        <Metric label="Heap" values={series(points, (p) => pct(p.heapUsed, p.heapMax))} format={(v) => `${v.toFixed(1)}%`} />
        <Metric label="Usuários conectados" values={series(points, (p) => p.users)} format={(v) => Math.round(v).toLocaleString("pt-BR")} />
      </div>
      <p className="flex items-center gap-1.5 text-[11px] text-muted">
        <TrendingUp className="size-3" aria-hidden />
        Guardamos só números agregados de cada coleta, por até 30 dias, visíveis para o workspace.
      </p>
    </Panel>
  );
}
