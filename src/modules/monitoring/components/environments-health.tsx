import Link from "next/link";
import { ArrowRight, ChevronDown, CircleCheck, CircleDashed, OctagonAlert, Server, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import type { EnvironmentOverview } from "../queries";

/** Mesmos rótulos e ícones do Monitoramento: a situação não depende só da cor. */
const STATUS = {
  critico: { label: "Crítico", icon: OctagonAlert, text: "text-danger", bar: "bg-danger", edge: "before:bg-danger" },
  atencao: { label: "Atenção", icon: TriangleAlert, text: "text-warning", bar: "bg-warning", edge: "before:bg-warning" },
  ok: { label: "Saudável", icon: CircleCheck, text: "text-success", bar: "bg-success", edge: "before:bg-success" },
} as const;
const RANK = { critico: 0, atencao: 1, ok: 2 } as const;
/** Disco a partir de 80% em âmbar. */
const DISK_WARN = 80;
/** Cartões visíveis de início; o resto abre em "Ver todos" (sem JS). */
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
 * Fluig). Do pior para o melhor, sem busca nem filtro: a barra resume a proporção e os cartões
 * levam direto ao Monitoramento do ambiente.
 */
export function EnvironmentsHealth({ environments, overview, now }: { environments: Env[]; overview: EnvironmentOverview[]; now: number }) {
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

  const segments = [
    { key: "critico", n: counts.critico, label: "críticos", className: STATUS.critico.bar },
    { key: "atencao", n: counts.atencao, label: "em atenção", className: STATUS.atencao.bar },
    { key: "ok", n: counts.ok, label: "saudáveis", className: STATUS.ok.bar },
    { key: "sem", n: counts.sem, label: "sem coleta", className: "bg-border" },
  ].filter((s) => s.n > 0);

  return (
    <section aria-labelledby="saude-ambientes" className="space-y-4 rounded-xl bg-surface p-5 shadow-sm">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <div>
          <h2 id="saude-ambientes" className="flex items-center gap-2 text-sm font-semibold">
            <Server className="size-4 text-accent" aria-hidden />
            Saúde dos ambientes
          </h2>
          <p className="mt-0.5 text-xs text-muted">Última coleta guardada nos últimos 7 dias, agendada ou aberta no Monitoramento.</p>
        </div>
        <Link href="/monitoramento" className="group inline-flex items-center gap-1 text-xs text-accent hover:underline">
          Abrir Monitoramento
          <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
        </Link>
      </div>

      {total === 0 ? (
        <p className="text-sm text-muted">
          Nenhum ambiente com acesso ao portal.{" "}
          <Link href="/ambientes" className="text-accent hover:underline">Cadastrar ambiente</Link>
        </p>
      ) : (
        <>
          {/* Proporção dos ambientes por situação. */}
          <div className="space-y-2">
            <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden>
              {segments.map((s) => (
                <span key={s.key} className={cn("h-full first:rounded-l-full last:rounded-r-full", s.className)} style={{ flexGrow: s.n }} />
              ))}
            </div>
            <ul aria-label="Ambientes por situação" className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
              {segments.map((s) => (
                <li key={s.key} className="inline-flex items-center gap-1.5 text-muted">
                  <span className={cn("size-2 rounded-full", s.className)} aria-hidden />
                  <span className="font-semibold text-foreground tabular-nums">{s.n}</span> {s.label}
                </li>
              ))}
              <li className="ml-auto text-muted tabular-nums">{total} no total</li>
            </ul>
          </div>

          <EnvGrid rows={rows.slice(0, VISIBLE)} now={now} multiClient={multiClient} />
          {rows.length > VISIBLE && (
            <details className="group">
              <summary className="mx-auto flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:bg-surface-2 hover:text-foreground [&::-webkit-details-marker]:hidden">
                <span className="group-open:hidden">Ver todos os {total} ambientes</span>
                <span className="hidden group-open:inline">Mostrar menos</span>
                <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" aria-hidden />
              </summary>
              <div className="mt-3">
                <EnvGrid rows={rows.slice(VISIBLE)} now={now} multiClient={multiClient} />
              </div>
            </details>
          )}
        </>
      )}
    </section>
  );
}

function EnvGrid({ rows, now, multiClient }: { rows: Row[]; now: number; multiClient: boolean }) {
  return (
    <ul className="grid gap-3 @2xl/main:grid-cols-2 @5xl/main:grid-cols-3 @6xl/main:grid-cols-4">
      {rows.map(({ env, o }) => (
        <li key={env.id}>
          <EnvCard env={env} o={o} now={now} multiClient={multiClient} />
        </li>
      ))}
    </ul>
  );
}

function EnvCard({ env, o, now, multiClient }: { env: Env; o: EnvironmentOverview | null; now: number; multiClient: boolean }) {
  const st = o ? STATUS[o.status] : null;
  const Icon = st?.icon ?? CircleDashed;
  const disk = o?.diskPct == null ? null : Math.min(100, Math.max(0, o.diskPct));
  const failing = o?.servicesFailing ?? null;

  return (
    <Link
      href={`/monitoramento?env=${env.id}`}
      className={cn(
        "group relative flex h-full flex-col gap-3 overflow-hidden rounded-lg bg-surface-2/50 p-3.5 pl-4 ring-1 ring-border/60 transition hover:-translate-y-0.5 hover:bg-surface-2 hover:ring-border focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none",
        // Faixa lateral na cor da situação.
        "before:absolute before:inset-y-0 before:left-0 before:w-0.5",
        st ? st.edge : "before:bg-border",
      )}
    >
      <div className="flex items-start gap-2.5">
        <Icon className={cn("mt-0.5 size-4 shrink-0", st?.text ?? "text-muted")} aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium" title={env.name}>{env.name}</p>
          <p className="truncate font-mono text-[11px] text-muted" title={env.host}>
            {multiClient && env.client ? `${env.client} · ` : ""}
            {env.host}
          </p>
        </div>
        <span className={cn("shrink-0 text-[11px] font-medium", st?.text ?? "text-muted")}>{st?.label ?? "Sem coleta"}</span>
      </div>

      {o ? (
        <dl className="mt-auto grid grid-cols-3 gap-2 text-xs">
          <div>
            <dt className="text-[11px] text-muted">Alertas</dt>
            <dd className={cn("font-semibold tabular-nums", o.alerts > 0 ? st?.text : "text-foreground")}>{o.alerts}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-muted">Serviços</dt>
            <dd className={cn("font-semibold tabular-nums", failing ? "text-danger" : "text-foreground")}>
              {failing === null ? "—" : failing === 0 ? "ok" : `${failing} em falha`}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] text-muted">Disco</dt>
            <dd className="space-y-1">
              <span className={cn("block font-semibold tabular-nums", disk !== null && disk >= DISK_WARN ? "text-warning" : "text-foreground")}>
                {disk === null ? "—" : `${disk.toFixed(0)}%`}
              </span>
              {disk !== null && (
                <span aria-hidden className="block h-1 overflow-hidden rounded-full bg-border">
                  <span className={cn("block h-full rounded-full", disk >= DISK_WARN ? "bg-warning" : "bg-accent")} style={{ width: `${disk}%` }} />
                </span>
              )}
            </dd>
          </div>
        </dl>
      ) : (
        <p className="mt-auto text-xs text-muted">Ainda sem coleta. Abra o ambiente para coletar.</p>
      )}

      {o && <p className="text-[11px] text-muted">Coletado {ago(o.collectedAt, now)}</p>}
    </Link>
  );
}
