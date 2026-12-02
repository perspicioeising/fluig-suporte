"use client";

import { useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { useEnvironment } from "@/modules/environments/components/environment-context";
import type { EnvironmentOverview } from "../queries";

const STATUS = {
  ok: { label: "Saudável", dot: "bg-success", text: "text-success" },
  atencao: { label: "Atenção", dot: "bg-warning", text: "text-warning" },
  critico: { label: "Crítico", dot: "bg-danger", text: "text-danger" },
} as const;
const RANK = { critico: 0, atencao: 1, ok: 2 } as const;
type Filter = "todos" | "critico" | "atencao" | "ok" | "sem-coleta";
const PAGE = 50;

function ago(iso: string, now: number): string {
  const min = Math.round((now - Date.parse(iso)) / 60_000);
  if (min < 60) return `há ${Math.max(1, min)} min`;
  const h = Math.round(min / 60);
  return h < 24 ? `há ${h} h` : `há ${Math.round(h / 24)} d`;
}

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/**
 * Todos os ambientes com acesso ao portal pela última coleta guardada (manual ou agendada), sem
 * chamar o Fluig. Tabela com busca, filtro por situação e ordenação do pior para o melhor: aguenta
 * centenas de ambientes. Clicar numa linha seleciona o ambiente (vale para todas as telas).
 */
export function EnvironmentsOverview({
  environments,
  overview,
  currentId,
  now,
}: {
  environments: { id: string; name: string; host: string; client?: string | null }[];
  overview: EnvironmentOverview[];
  currentId: string | null;
  /** Hora de referência (do servidor) para "há N min". */
  now: number;
}) {
  const ctx = useEnvironment();
  const router = useRouter();
  const pathname = usePathname();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("todos");
  const [limit, setLimit] = useState(PAGE);

  const rows = useMemo(() => {
    const byId = new Map(overview.map((o) => [o.environmentId, o]));
    return environments
      .map((e) => ({ env: e, o: byId.get(e.id) ?? null }))
      .sort((a, b) => (a.o ? RANK[a.o.status] : 3) - (b.o ? RANK[b.o.status] : 3) || (b.o?.alerts ?? 0) - (a.o?.alerts ?? 0) || a.env.name.localeCompare(b.env.name));
  }, [environments, overview]);

  const counts = useMemo(() => {
    const c = { todos: rows.length, critico: 0, atencao: 0, ok: 0, "sem-coleta": 0 } as Record<Filter, number>;
    for (const r of rows) c[r.o ? r.o.status : "sem-coleta"]++;
    return c;
  }, [rows]);

  // Vários clientes (analista TOTVS): mostra e busca pelo cliente.
  const multiClient = new Set(environments.map((e) => e.client ?? null)).size > 1;
  const words = norm(query).split(/\s+/).filter(Boolean);
  const shown = rows.filter((r) => {
    if (filter !== "todos" && (r.o ? r.o.status : "sem-coleta") !== filter) return false;
    const hay = norm(`${r.env.name} ${r.env.host} ${r.env.client ?? ""}`);
    return words.every((w) => hay.includes(w));
  });

  function open(id: string) {
    ctx?.select(id);
    router.replace(`${pathname}?aba=geral`, { scroll: false });
  }

  const chip = (active: boolean) =>
    cn("rounded-full px-3 py-1 text-xs transition-colors", active ? "bg-primary text-primary-foreground" : "bg-surface-2 text-muted hover:text-foreground");
  const LABEL: Record<Filter, string> = { todos: "Todos", critico: "Críticos", atencao: "Atenção", ok: "Saudáveis", "sem-coleta": "Sem coleta" };

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(PAGE);
            }}
            placeholder={multiClient ? "Buscar ambiente por nome, endereço ou cliente…" : "Buscar ambiente por nome ou endereço…"}
            aria-label="Buscar ambiente"
            className="h-9 w-full rounded-lg bg-surface pr-3 pl-9 text-sm ring-1 ring-border placeholder:text-muted focus:ring-2 focus:ring-accent focus:outline-none"
          />
        </div>
        {(Object.keys(LABEL) as Filter[]).map((f) => (
          <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={chip(filter === f)} disabled={f !== "todos" && counts[f] === 0}>
            {LABEL[f]} <span className="tabular-nums">{counts[f]}</span>
          </button>
        ))}
      </div>

      <div className="overflow-x-auto rounded-xl bg-surface shadow-sm">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="px-4 py-2.5 font-medium">Ambiente</th>
              {multiClient && <th className="px-4 py-2.5 font-medium">Cliente</th>}
              <th className="px-4 py-2.5 font-medium">Situação</th>
              <th className="px-4 py-2.5 text-right font-medium">Alertas</th>
              <th className="px-4 py-2.5 text-right font-medium">Disco</th>
              <th className="px-4 py-2.5 text-right font-medium">Serviços em falha</th>
              <th className="px-4 py-2.5 text-right font-medium">Última coleta</th>
            </tr>
          </thead>
          <tbody>
            {shown.slice(0, limit).map(({ env, o }) => {
              const st = o ? STATUS[o.status] : null;
              return (
                <tr
                  key={env.id}
                  onClick={() => open(env.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      open(env.id);
                    }
                  }}
                  tabIndex={0}
                  aria-current={env.id === currentId ? "true" : undefined}
                  className={cn(
                    "cursor-pointer border-t border-border/60 transition-colors outline-none hover:bg-surface-2/60 focus-visible:bg-surface-2",
                    env.id === currentId && "bg-accent/8",
                  )}
                >
                  <td className="px-4 py-2.5">
                    <span className="block font-medium">{env.name}</span>
                    <span className="block font-mono text-[11px] text-muted">{env.host}</span>
                  </td>
                  {multiClient && <td className="px-4 py-2.5 text-xs">{env.client ?? "—"}</td>}
                  <td className="px-4 py-2.5">
                    <span className="inline-flex items-center gap-1.5">
                      <span className={cn("size-2 rounded-full", st?.dot ?? "bg-border")} aria-hidden />
                      <span className={cn("text-xs font-medium", st?.text ?? "text-muted")}>{st?.label ?? "Sem coleta"}</span>
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{o ? o.alerts : "—"}</td>
                  <td className={cn("px-4 py-2.5 text-right tabular-nums", o?.diskPct !== null && o?.diskPct !== undefined && o.diskPct >= 80 && "text-warning")}>
                    {o?.diskPct !== null && o?.diskPct !== undefined ? `${o.diskPct.toFixed(0)}%` : "—"}
                  </td>
                  <td className={cn("px-4 py-2.5 text-right tabular-nums", (o?.servicesFailing ?? 0) > 0 && "text-danger")}>{o?.servicesFailing ?? "—"}</td>
                  <td className="px-4 py-2.5 text-right text-xs text-muted">{o ? ago(o.collectedAt, now) : "—"}</td>
                </tr>
              );
            })}
            {shown.length === 0 && (
              <tr>
                <td colSpan={multiClient ? 7 : 6} className="px-4 py-8 text-center text-sm text-muted">Nenhum ambiente com esse filtro.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {shown.length > limit && (
        <button type="button" onClick={() => setLimit((l) => l + PAGE)} className="mx-auto block inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-surface-2 px-3.5 text-sm font-medium text-foreground transition active:scale-[0.98] hover:bg-border/70 disabled:pointer-events-none disabled:opacity-50">
          Mostrar mais ({shown.length - limit})
        </button>
      )}
      <p className="text-[11px] text-muted">Pela última coleta guardada nos últimos 7 dias (agendada ou aberta na tela). Clique para abrir o ambiente.</p>
    </section>
  );
}
