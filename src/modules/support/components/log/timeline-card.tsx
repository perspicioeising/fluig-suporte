import { Activity } from "lucide-react";
import { Panel } from "@/components/ui/panel";
import type { AnalysisResult } from "../../stream-reader";
import { formatDuration, formatLogTime } from "../../format";

/** Mini gráfico de barras da timeline (erros + avisos por janela), sem dependências. */
export function TimelineCard({ result }: { result: AnalysisResult }) {
  const { timeline, bucketMs } = result.summary;
  if (timeline.length === 0) return null;
  const max = Math.max(1, ...timeline.map((b) => b.total));

  return (
    <Panel title="Linha do tempo" icon={Activity}>
      <p className="text-xs text-muted">
        Eventos por janela de {formatDuration(bucketMs)}. Vermelho = erros, amarelo = avisos. Passe o mouse para detalhes.
      </p>
      <div className="flex h-28 items-end gap-px overflow-hidden rounded-md border border-border bg-surface-2 p-1">
        {timeline.map((b) => {
          const h = (n: number) => `${Math.max(n > 0 ? 6 : 0, (n / max) * 100)}%`;
          const title = `${formatLogTime(b.startEpochMs)} — ${b.total} evento(s): ${b.errors} erro(s), ${b.warns} aviso(s)`;
          return (
            <div key={b.startEpochMs} className="flex h-full min-w-[2px] flex-1 flex-col justify-end" title={title}>
              <div className="w-full bg-danger" style={{ height: h(b.errors) }} />
              <div className="w-full bg-warning" style={{ height: h(b.warns) }} />
              <div className="w-full bg-border" style={{ height: h(b.total - b.errors - b.warns) }} />
            </div>
          );
        })}
      </div>
    </Panel>
  );
}
