import { ChartLine, HardDrive, History } from "lucide-react";
import { Panel } from "@/components/ui/panel";
import { cn } from "@/lib/utils";
import type { TrendResult } from "../history";
import { projectDiskFull } from "../trend";
import { formatBytes } from "../format";

const DAY_MS = 86_400_000;

/**
 * Projeção de quando o disco enche, a partir das coletas guardadas (até 30 dias). Ajuda a antecipar
 * o problema mais comum relatado pelo suporte: disco cheio sem aviso. Os gráficos de cada indicador
 * ficam na aba Linha do tempo.
 */
export function TrendPanel({ trend, onOpenTimeline }: { trend: TrendResult; onOpenTimeline?: () => void }) {
  if (!trend.available) {
    return (
      <Panel title="Projeção de disco" icon={History}>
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
      title="Projeção de disco"
      icon={History}
      aside={
        <span className="flex items-center gap-3">
          <span className="text-xs text-muted">{points.length} coleta(s) · {periodLabel}</span>
          {onOpenTimeline && (
            <button
              type="button"
              onClick={onOpenTimeline}
              className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-surface-2 px-3 text-xs font-medium text-foreground transition active:scale-[0.98] hover:bg-border/70 disabled:pointer-events-none disabled:opacity-50"
            >
              <ChartLine className="size-3.5" aria-hidden />
              Ver linha do tempo
            </button>
          )}
        </span>
      }
    >
      <div
        className={cn(
          "flex items-start gap-3 rounded-lg border p-3",
          projection.kind === "enche" && projection.days < 30
            ? "border-danger/40 bg-danger/10"
            : projection.kind === "enche"
              ? "border-warning-line bg-warning-soft"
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

    </Panel>
  );
}
