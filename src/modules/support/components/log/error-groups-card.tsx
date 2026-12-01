import { ListTree } from "lucide-react";
import { Panel } from "@/components/ui/panel";
import { cn } from "@/lib/utils";
import type { ErrorGroup } from "../../log-analysis";
import { LEVEL_STYLE } from "./log-styles";

const MAX_GROUPS = 50;

/** Erros e avisos equivalentes (ignorando números, ids e datas), do mais frequente ao menos. */
export function ErrorGroupsCard({ groups }: { groups: ErrorGroup[] }) {
  if (groups.length === 0) return null;
  return (
    <Panel title={`Erros e avisos agrupados (${groups.length})`} icon={ListTree}>
      <p className="text-xs text-muted">
        Ocorrências equivalentes (ignorando números, ids e datas) foram agrupadas, da mais frequente para a menos.
      </p>
      <ul className="divide-y divide-border">
        {groups.slice(0, MAX_GROUPS).map((g) => (
          <li key={g.signature} className="py-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className={cn("font-mono font-semibold", LEVEL_STYLE[g.level])}>{g.level}</span>
              <span className="rounded bg-surface-2 px-1.5 py-0.5 tabular-nums">{g.count}×</span>
              {g.exception && <span className="font-mono text-muted">{g.exception}</span>}
              <span className="text-muted">· linha {g.firstLine}</span>
            </div>
            <p className="mt-1 text-sm break-all">{g.sample}</p>
            <p className="font-mono text-[11px] text-muted/70">{g.category}</p>
          </li>
        ))}
      </ul>
      {groups.length > MAX_GROUPS && (
        <p className="text-xs text-muted">Mostrando os {MAX_GROUPS} grupos mais frequentes de {groups.length}.</p>
      )}
    </Panel>
  );
}
