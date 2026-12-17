import Link from "next/link";
import { ArrowRight, ChevronDown, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { EnvironmentOverview } from "../queries";

/** Rótulos e cores do Monitoramento. A cor fica só no ponto e no rótulo da situação. */
const STATUS = {
  critico: { label: "Crítico", dot: "bg-danger", text: "text-danger" },
  atencao: { label: "Atenção", dot: "bg-warning", text: "text-warning" },
  ok: { label: "Saudável", dot: "bg-success", text: "text-success" },
} as const;
const RANK = { critico: 0, atencao: 1, ok: 2 } as const;
/** Disco a partir de 80% em âmbar. */
const DISK_WARN = 80;
/** Linhas visíveis de início; o resto abre em "Ver todos" (sem JS). */
const VISIBLE = 8;

type Env = { id: string; name: string; host: string; client: string | null };
type Row = { env: Env; o: EnvironmentOverview | null };

function ago(iso: string, now: number): string {
  const min = Math.round((now - Date.parse(iso)) / 60_000);
  if (min < 60) return `há ${Math.max(1, min)} min`;
  const h = Math.round(min / 60);
  return h < 24 ? `há ${h} h` : `há ${Math.round(h / 24)} d`;
}

/**
 * Saúde de todos os ambientes com acesso ao portal, pela última coleta guardada (sem chamar o
 * Fluig). Resumo em números e uma lista enxuta, do pior para o melhor; cada linha leva ao
 * Monitoramento do ambiente. Sem busca nem filtro.
 */
export function EnvironmentsHealth({
  environments,
  overview,
  now,
  embedded = false,
}: {
  environments: Env[];
  overview: EnvironmentOverview[];
  now: number;
  /** Dentro de outro painel (Início): sem título nem resumo próprios, só a lista. */
  embedded?: boolean;
}) {
  const byId = new Map(overview.map((o) => [o.environmentId, o]));
  const rows: Row[] = environments
    .map((env) => ({ env, o: byId.get(env.id) ?? null }))
    .sort(
      (a, b) =>
        (a.o ? RANK[a.o.status] : 3) - (b.o ? RANK[b.o.status] : 3) ||
        (b.o?.alerts ?? 0) - (a.o?.alerts ?? 0) ||
        a.env.name.localeCompare(b.env.name),
    );
  const counts = { critico: 0, atencao: 0, ok: 0, sem: 0 };
  for (const r of rows) counts[r.o ? r.o.status : "sem"] += 1;
  const multiClient = new Set(environments.map((e) => e.client)).size > 1;
  const total = rows.length;

  const stats = [
    { key: "critico", n: counts.critico, label: "Críticos", dot: STATUS.critico.dot },
    { key: "atencao", n: counts.atencao, label: "Em atenção", dot: STATUS.atencao.dot },
    { key: "ok", n: counts.ok, label: "Saudáveis", dot: STATUS.ok.dot },
    { key: "sem", n: counts.sem, label: "Sem coleta", dot: "bg-border" },
  ];

  return (
    <section aria-labelledby={embedded ? undefined : "saude-ambientes"} aria-label={embedded ? "Situação atual dos ambientes" : undefined} className="space-y-5">
      <header className={cn("flex flex-wrap items-end justify-between gap-x-4 gap-y-1", embedded && "hidden")}>
        <div>
          <h2 id="saude-ambientes" className="text-lg font-semibold tracking-tight">Saúde dos ambientes</h2>
          <p className="text-sm text-muted">
            {total === 1 ? "1 ambiente monitorado" : `${total} ambientes monitorados`} · última coleta dos últimos 7 dias
          </p>
        </div>
        <Link href="/monitoramento" className="group inline-flex items-center gap-1 text-sm text-muted transition-colors hover:text-foreground">
          Monitoramento
          <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
        </Link>
      </header>

      {total === 0 ? (
        <p className="rounded-xl bg-surface px-5 py-8 text-center text-sm text-muted shadow-sm">
          Nenhum ambiente com acesso ao portal.{" "}
          <Link href="/ambientes" className="text-accent hover:underline">Cadastrar ambiente</Link>
        </p>
      ) : (
        <>
          {/* Resumo: um número por situação, sem cartões coloridos. */}
          <dl className={cn("grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-border/50 shadow-sm @2xl/main:grid-cols-4", embedded && "hidden")}>
            {stats.map((s) => (
              <div key={s.key} className="bg-surface px-5 py-4">
                <dt className="flex items-center gap-2 text-xs text-muted">
                  <span className={cn("size-1.5 rounded-full", s.dot)} aria-hidden />
                  {s.label}
                </dt>
                <dd className={cn("mt-1 text-2xl font-semibold tabular-nums", s.n === 0 && "text-muted/60")}>{s.n}</dd>
              </div>
            ))}
          </dl>

          <div className={cn("overflow-hidden rounded-xl bg-surface", embedded ? "-mx-5 -mb-5 rounded-none rounded-b-2xl border-t border-border/50" : "shadow-sm")}>
            {/* Cabeçalho das colunas (telas largas). */}
            <div
              aria-hidden
              className="hidden grid-cols-[minmax(0,1fr)_6rem_7rem_8rem_6rem_1rem] gap-4 px-5 pt-3 pb-2 text-[11px] font-medium tracking-wide text-muted uppercase @3xl/main:grid"
            >
              <span>Ambiente</span>
              <span className="text-right">Alertas</span>
              <span className="text-right">Serviços</span>
              <span>Disco</span>
              <span className="text-right">Coleta</span>
              <span />
            </div>
            <EnvList rows={rows.slice(0, VISIBLE)} now={now} multiClient={multiClient} />
            {rows.length > VISIBLE && (
              <details className="group border-t border-border/50">
                <summary className="flex cursor-pointer list-none items-center justify-center gap-1.5 px-5 py-2.5 text-xs font-medium text-muted transition-colors hover:text-foreground [&::-webkit-details-marker]:hidden">
                  <span className="group-open:hidden">Ver todos os {total} ambientes</span>
                  <span className="hidden group-open:inline">Mostrar menos</span>
                  <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" aria-hidden />
                </summary>
                <EnvList rows={rows.slice(VISIBLE)} now={now} multiClient={multiClient} />
              </details>
            )}
          </div>
        </>
      )}
    </section>
  );
}

function EnvList({ rows, now, multiClient }: { rows: Row[]; now: number; multiClient: boolean }) {
  return (
    <ul className="divide-y divide-border/50">
      {rows.map(({ env, o }) => (
        <li key={env.id}>
          <EnvRow env={env} o={o} now={now} multiClient={multiClient} />
        </li>
      ))}
    </ul>
  );
}

function EnvRow({ env, o, now, multiClient }: { env: Env; o: EnvironmentOverview | null; now: number; multiClient: boolean }) {
  const st = o ? STATUS[o.status] : null;
  const disk = o?.diskPct == null ? null : Math.min(100, Math.max(0, o.diskPct));
  const failing = o?.servicesFailing ?? null;

  return (
    <Link
      href={`/monitoramento?env=${env.id}`}
      className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-5 py-3 transition-colors hover:bg-surface-2/60 focus-visible:bg-surface-2 focus-visible:outline-none @3xl/main:grid-cols-[minmax(0,1fr)_6rem_7rem_8rem_6rem_1rem]"
    >
      {/* Ambiente + situação */}
      <span className="flex min-w-0 items-center gap-3">
        <span className={cn("size-2 shrink-0 rounded-full", st?.dot ?? "bg-border")} aria-hidden />
        <span className="min-w-0">
          <span className="flex items-baseline gap-2">
            <span className="truncate text-sm font-medium">{env.name}</span>
            <span className={cn("shrink-0 text-xs", st?.text ?? "text-muted")}>{st?.label ?? "Sem coleta"}</span>
          </span>
          <span className="block truncate text-xs text-muted">
            {multiClient && env.client ? `${env.client} · ` : ""}
            <span className="font-mono text-[11px]">{env.host}</span>
          </span>
        </span>
      </span>

      {/* Em telas estreitas: só um resumo à direita. */}
      <span className="text-right text-xs text-muted tabular-nums @3xl/main:hidden">
        {o ? `${o.alerts} ${o.alerts === 1 ? "alerta" : "alertas"}${disk !== null ? ` · disco ${disk.toFixed(0)}%` : ""}` : "—"}
      </span>

      <span className="hidden text-right text-sm tabular-nums @3xl/main:block">{o ? o.alerts : <span className="text-muted">—</span>}</span>
      <span className={cn("hidden text-right text-sm @3xl/main:block", failing ? "text-danger" : "text-muted")}>
        {failing === null ? "—" : failing === 0 ? "ok" : `${failing} em falha`}
      </span>
      <span className="hidden items-center gap-2 @3xl/main:flex">
        {disk === null ? (
          <span className="text-sm text-muted">—</span>
        ) : (
          <>
            <span aria-hidden className="h-1 flex-1 overflow-hidden rounded-full bg-border/70">
              <span className={cn("block h-full rounded-full", disk >= DISK_WARN ? "bg-warning" : "bg-foreground/40")} style={{ width: `${disk}%` }} />
            </span>
            <span className={cn("w-9 text-right text-sm tabular-nums", disk >= DISK_WARN && "text-warning")}>{disk.toFixed(0)}%</span>
          </>
        )}
      </span>
      <span className="hidden text-right text-xs text-muted @3xl/main:block">{o ? ago(o.collectedAt, now) : "—"}</span>
      <ChevronRight className="hidden size-4 text-muted opacity-0 transition group-hover:translate-x-0.5 group-hover:opacity-100 @3xl/main:block" aria-hidden />
    </Link>
  );
}
