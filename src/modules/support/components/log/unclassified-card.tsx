import { HelpCircle } from "lucide-react";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { cn } from "@/lib/utils";
import { groupText, isSlowMonitorLine, issueMatches, KNOWN_ISSUES } from "../../known-issues";
import type { ErrorGroup } from "../../log-analysis";
import { LEVEL_STYLE } from "./log-styles";

const MAX = 8;

/**
 * Erros frequentes que nenhuma regra de "problema conhecido" reconheceu. Existe para deixar claro
 * que a lista de problemas conhecidos não cobre tudo: o que não foi classificado aparece aqui,
 * com atalho para o Explorador.
 */
export function UnclassifiedCard({
  groups,
  onOpen,
  exclude,
}: {
  groups: ErrorGroup[];
  onOpen: (term: string) => void;
  /** Padrões já listados em Problemas conhecidos como mensagem documentada. */
  exclude?: Set<string>;
}) {
  const errors = groups.filter((g) => g.level !== "WARN" && !isSlowMonitorLine(g.category));
  const total = errors.reduce((a, g) => a + g.count, 0);
  const unclassified = errors.filter((g) => !exclude?.has(g.signature) && !KNOWN_ISSUES.some((k) => issueMatches(k, groupText(g))));
  if (unclassified.length === 0) return null;
  const uncoveredCount = unclassified.reduce((a, g) => a + g.count, 0);

  return (
    <CollapsiblePanel title={`Erros sem regra conhecida (${unclassified.length})`} icon={HelpCircle}>
      <p className="text-sm text-muted">
        {uncoveredCount.toLocaleString("pt-BR")} de {total.toLocaleString("pt-BR")} erros ({unclassified.length} padrões) não se
        encaixam em nenhum problema conhecido. Os mais frequentes:
      </p>
      <ul className="space-y-1">
        {unclassified.slice(0, MAX).map((g) => {
          const term = g.exception ?? g.sample.slice(0, 60);
          return (
            <li key={g.signature}>
              <button
                type="button"
                onClick={() => onOpen(term)}
                className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-surface-2"
              >
                <span className={cn("w-12 shrink-0 font-mono text-[11px] font-semibold", LEVEL_STYLE[g.level])}>{g.level}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-mono text-xs">{g.exception ?? g.sample}</span>
                  <span className="block truncate font-mono text-[10px] text-muted">{g.category}</span>
                </span>
                <span className="shrink-0 text-xs font-medium tabular-nums">{g.count.toLocaleString("pt-BR")}×</span>
              </button>
            </li>
          );
        })}
      </ul>
    </CollapsiblePanel>
  );
}
