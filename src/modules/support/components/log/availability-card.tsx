import { Power } from "lucide-react";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import type { Restart } from "../../log-analysis";
import type { AnalysisResult } from "../../stream-reader";
import { formatDuration, formatLogTime } from "../../format";

const RESTART_CAUSE: Record<NonNullable<Restart["precededByCrashSignal"]>, string> = {
  oom: "precedido por falta de memória (OutOfMemory)",
  fatal: "precedido por erro FATAL",
};

const STARTUP_FAILURE_LABEL: Record<NonNullable<Restart["startupFailureCause"]>, { text: string; cls: string }> = {
  "db-connection": {
    text: "serviço pode não ter subido: sem conexão com o banco",
    cls: "border-danger/40 bg-danger/10 text-danger",
  },
  "port-in-use": {
    text: "serviço pode não ter subido: porta em uso",
    cls: "border-danger/40 bg-danger/10 text-danger",
  },
  "update-failed": {
    text: "serviço pode não ter subido: update de banco falhou",
    cls: "border-danger/40 bg-danger/10 text-danger",
  },
};

/** Reinícios do servidor (janelas de indisponibilidade), com causa provável e alerta de crash loop. */
export function AvailabilityCard({ result }: { result: AnalysisResult }) {
  const { restarts, crashLoop } = result.summary.availability;
  if (restarts.length === 0) {
    return (
      <CollapsiblePanel title="Disponibilidade e reinícios" icon={Power}>
        <p className="text-sm text-muted">
          Nenhum reinício do servidor foi detectado no trecho analisado (não há marcos de subida como
          &ldquo;up and running&rdquo; / WildFly started). Isso sugere que o serviço permaneceu no ar durante o período
          coberto — uma indisponibilidade percebida pode ter sido de lentidão, rede ou infraestrutura, não de queda do processo.
        </p>
      </CollapsiblePanel>
    );
  }

  return (
    <CollapsiblePanel
      title={`Disponibilidade e reinícios (${restarts.length})`}
      icon={Power}
      aside={
        crashLoop ? (
          <span className="rounded-full border border-danger/40 bg-danger/10 px-2 py-0.5 text-[11px] font-medium text-danger">possível crash loop</span>
        ) : undefined
      }
    >
      {crashLoop && (
        <p className="rounded-md border border-danger/40 bg-danger/10 p-2.5 text-sm text-danger">
          <strong>Instabilidade grave:</strong> vários reinícios em janela curta (possível crash loop). O serviço subiu e
          caiu repetidas vezes — investigue a causa que antecede os reinícios.
        </p>
      )}
      <p className="text-xs text-muted">
        Cada reinício é uma janela de indisponibilidade: o serviço caiu e voltou. O tempo é medido quando há uma parada
        registrada antes da subida.
      </p>
      <ul className="divide-y divide-border">
        {restarts.map((r, i) => (
          <li key={`${r.epochMs}-${i}`} className="flex flex-wrap items-center gap-2 py-2 text-sm">
            <span className="font-mono tabular-nums text-muted">{formatLogTime(r.epochMs)}</span>
            <span className="text-xs">reinício · linha {r.line}</span>
            {r.downtimeMs != null && (
              <span className="rounded border border-warning-line bg-warning-soft px-1.5 py-0.5 text-[11px] font-medium text-warning">
                fora por ~{formatDuration(r.downtimeMs)}
              </span>
            )}
            {r.precededByCrashSignal ? (
              <span className="rounded border border-danger/40 bg-danger/10 px-1.5 py-0.5 text-[11px] font-medium text-danger">
                {RESTART_CAUSE[r.precededByCrashSignal]}
              </span>
            ) : r.precededByShutdown ? (
              <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[11px] text-muted">
                parada registrada antes (possível manutenção)
              </span>
            ) : (
              <span className="rounded border border-warning-line bg-warning-soft px-1.5 py-0.5 text-[11px] text-warning">
                sem parada limpa antes (possível queda abrupta)
              </span>
            )}
            {r.startupFailureCause && (() => {
              const lbl = STARTUP_FAILURE_LABEL[r.startupFailureCause];
              return (
                <span className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${lbl.cls}`}>
                  ⚠ {lbl.text}
                </span>
              );
            })()}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted">
        Reinício &ldquo;sem parada limpa antes&rdquo; indica que o processo caiu sem shutdown ordenado (queda abrupta,
        kill, falha de infra). &ldquo;Parada registrada antes&rdquo; costuma ser restart planejado.
      </p>
    </CollapsiblePanel>
  );
}
