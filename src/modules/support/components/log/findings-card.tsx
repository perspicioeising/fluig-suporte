import { Info } from "lucide-react";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { cn } from "@/lib/utils";
import type { IssueFinding } from "../../known-issues";
import { officialSolution, type IssueSolution } from "../../solutions-types";
import { formatLogTime } from "../../format";
import { SolutionLink } from "../solution-link";
import { SEVERITY_LABEL, SEVERITY_STYLE } from "./log-styles";

const BORDER = { alta: "border-l-danger", media: "border-l-warning", baixa: "border-l-border" } as const;

/** Contagem por gravidade, visível com o cartão fechado. */
function SeverityChips({ findings }: { findings: IssueFinding[] }) {
  return (
    <span className="hidden items-center gap-1 @xl/main:flex">
      {(["alta", "media", "baixa"] as const).map((s) => {
        const n = findings.filter((f) => f.issue.severity === s).length;
        return n > 0 ? (
          <span key={s} className={cn("rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums", SEVERITY_STYLE[s])}>
            {n} {SEVERITY_LABEL[s].toLowerCase()}
          </span>
        ) : null;
      })}
    </span>
  );
}

/** Problemas conhecidos detectados no log, cada um com passos de investigação e solução oficial. */
export function FindingsCard({
  findings,
  solutions,
}: {
  findings: IssueFinding[];
  solutions: Map<string, IssueSolution>;
}) {
  return (
    <CollapsiblePanel title={`Problemas conhecidos (${findings.length})`} icon={Info} aside={<SeverityChips findings={findings} />}>
      {findings.length === 0 ? (
        <p className="text-sm text-muted">
          Nenhum padrão de problema conhecido foi encontrado. Isso não garante ausência de problemas; veja os grupos
          de erro abaixo.
        </p>
      ) : (
        <ul className="space-y-2">
          {findings.map((f) => {
            // Procedimento oficial da regra tem prioridade sobre o artigo achado pela busca na base.
            const solution = officialSolution(f.issue) ?? solutions.get(f.issue.id);
            return (
              <li key={f.issue.id} className={cn("rounded-lg border-l-4 bg-surface-2 p-3", BORDER[f.issue.severity])}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={cn("rounded border px-1.5 py-0.5 text-[11px] font-medium", SEVERITY_STYLE[f.issue.severity])}>
                    {SEVERITY_LABEL[f.issue.severity]}
                  </span>
                  <span className="text-sm font-medium">{f.issue.title}</span>
                  <span className="text-xs text-muted">
                    {f.count}× · a partir da linha {f.firstLine} · {formatLogTime(f.firstEpochMs)}
                  </span>
                </div>
                <p className="mt-1.5 text-sm text-muted">{f.issue.hint}</p>
                <p className="mt-1 font-mono text-xs break-all text-muted/80">{f.sample}</p>
                {f.issue.checks && f.issue.checks.length > 0 && (
                  <details className="mt-2 text-sm">
                    <summary className="cursor-pointer text-xs font-medium text-accent">
                      Como investigar ({f.issue.checks.length} passos)
                    </summary>
                    <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-xs text-muted">
                      {f.issue.checks.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ol>
                  </details>
                )}
                {solution && <SolutionLink solution={solution} issueTitle={f.issue.title} />}
              </li>
            );
          })}
        </ul>
      )}
    </CollapsiblePanel>
  );
}
