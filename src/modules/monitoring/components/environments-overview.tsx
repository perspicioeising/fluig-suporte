import Link from "next/link";
import { cn } from "@/lib/utils";
import type { EnvironmentOverview } from "../queries";

const STATUS = {
  ok: { label: "Saudável", dot: "bg-success" },
  atencao: { label: "Atenção", dot: "bg-warning" },
  critico: { label: "Crítico", dot: "bg-danger" },
} as const;

const RANK = { critico: 0, atencao: 1, ok: 2 } as const;

function ago(iso: string): string {
  const min = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (min < 60) return `há ${Math.max(1, min)} min`;
  const h = Math.round(min / 60);
  return h < 24 ? `há ${h} h` : `há ${Math.round(h / 24)} d`;
}

/**
 * Semáforo de todos os ambientes Basic, pela última coleta guardada (manual ou agendada). Ordena do
 * pior para o melhor, para o analista ver primeiro o que precisa de atenção. Clicar abre o ambiente.
 */
export function EnvironmentsOverview({
  environments,
  overview,
  currentId,
  tab,
}: {
  environments: { id: string; name: string }[];
  overview: EnvironmentOverview[];
  currentId: string;
  /** Aba aberta, mantida ao trocar de ambiente. */
  tab?: string;
}) {
  // Único seletor de ambiente do Monitoramento: aparece mesmo com um só ambiente (mostra qual é).
  if (environments.length === 0) return null;
  const byId = new Map(overview.map((o) => [o.environmentId, o]));
  const rows = environments
    .map((e) => ({ env: e, o: byId.get(e.id) }))
    .sort((a, b) => (a.o ? RANK[a.o.status] : 3) - (b.o ? RANK[b.o.status] : 3) || a.env.name.localeCompare(b.env.name));

  return (
    <nav aria-label="Ambientes monitorados" className="flex gap-2 overflow-x-auto pb-1">
      {rows.map(({ env, o }) => {
        const st = o ? STATUS[o.status] : null;
        return (
          <Link
            key={env.id}
            href={`/monitoramento?env=${env.id}${tab && tab !== "geral" ? `&aba=${tab}` : ""}`}
            aria-current={env.id === currentId ? "page" : undefined}
            className={cn(
              "flex min-w-44 shrink-0 flex-col gap-1 rounded-xl border bg-surface px-3 py-2 text-left transition hover:border-accent/50",
              env.id === currentId ? "border-accent shadow-[inset_0_-2px_0_var(--accent)]" : "border-border",
            )}
          >
            <span className="flex items-center gap-2 text-sm font-medium">
              <span className={cn("size-2.5 shrink-0 rounded-full", st?.dot ?? "bg-border")} aria-hidden />
              <span className="truncate">{env.name}</span>
            </span>
            <span className="text-[11px] text-muted">
              {o
                ? `${st!.label} · ${o.alerts} alerta(s)${o.diskPct !== null ? ` · disco ${o.diskPct.toFixed(0)}%` : ""} · ${ago(o.collectedAt)}`
                : "Sem coleta guardada"}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
