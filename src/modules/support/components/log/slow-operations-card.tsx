import { Clock } from "lucide-react";
import { Panel } from "@/components/ui/panel";
import { cn } from "@/lib/utils";
import type { SlowOperation } from "../../known-issues";
import { SLOW_CHECKS, type IssueSolution } from "../../solutions-types";
import { SolutionLink } from "../solution-link";
import { SEVERITY_LABEL, SEVERITY_STYLE } from "./log-styles";

/** Operações lentas (JSChronos acima de 30 s), da mais lenta para a menos. */
export function SlowOperationsCard({
  operations,
  solution,
}: {
  operations: SlowOperation[];
  solution: IssueSolution | undefined;
}) {
  if (operations.length === 0) return null;
  return (
    <Panel title={`Operações lentas (${operations.length})`} icon={Clock}>
      <p className="text-xs text-muted">
        O monitor do Fluig (JSChronos) registrou operações que demoraram a executar — listamos as que passaram de 30
        segundos. Tempos altos indicam gargalo (ex.: dataset/consulta pesada, serviço externo lento).
      </p>
      <ul className="divide-y divide-border">
        {operations.slice(0, 30).map((op) => (
          <li key={op.name} className="flex flex-wrap items-center gap-2 py-2 text-sm">
            <span className={cn("rounded border px-1.5 py-0.5 text-[11px] font-medium", SEVERITY_STYLE[op.severity])}>
              {SEVERITY_LABEL[op.severity]}
            </span>
            <span className="font-mono tabular-nums text-danger">{op.maxSeconds}s</span>
            <span className="min-w-0 flex-1 truncate font-mono text-xs" title={op.name}>{op.name}</span>
            <span className="shrink-0 text-xs text-muted">{op.count}×</span>
          </li>
        ))}
      </ul>
      <details className="text-sm">
        <summary className="cursor-pointer text-xs font-medium text-accent">
          Como investigar ({SLOW_CHECKS.length} passos)
        </summary>
        <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-xs text-muted">
          {SLOW_CHECKS.map((c, i) => (
            <li key={i}>{c}</li>
          ))}
        </ol>
      </details>
      {solution && <SolutionLink solution={solution} />}
    </Panel>
  );
}
