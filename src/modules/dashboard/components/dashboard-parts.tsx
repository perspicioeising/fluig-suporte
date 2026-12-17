import Link from "next/link";
import { ArrowUpRight, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { DASHBOARD_TZ, average, type DailyPoint, type HealthStatus } from "../stats";

type Tone = "accent" | "success" | "warning" | "danger";
const TONE_TEXT: Record<Tone, string> = { accent: "text-accent", success: "text-success", warning: "text-warning", danger: "text-danger" };
const TONE_BG: Record<Tone, string> = { accent: "bg-accent", success: "bg-success", warning: "bg-warning", danger: "bg-danger" };

const dayLabel = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: DASHBOARD_TZ });
const weekdayLabel = new Intl.DateTimeFormat("pt-BR", { weekday: "short", timeZone: DASHBOARD_TZ });
/** Meio-dia do dia (AAAA-MM-DD) em São Paulo: evita trocar de dia ao formatar. */
const noonOf = (day: string) => new Date(`${day}T12:00:00-03:00`);
export const formatDay = (day: string) => dayLabel.format(noonOf(day));
export const formatWeekday = (day: string) => weekdayLabel.format(noonOf(day)).replace(".", "");

/**
 * Barras por dia com a linha tracejada da média (inspiração: painéis de observabilidade). O dia de
 * hoje fica na cor do cartão; os demais, discretos. Cada barra tem dica com o dia e o valor.
 */
export function MiniBars({ points, tone = "accent", format = (v) => v.toLocaleString("pt-BR") }: { points: DailyPoint[]; tone?: Tone; format?: (v: number) => string }) {
  const max = Math.max(...points.map((p) => p.value), 0);
  const avg = average(points) ?? 0;
  const empty = max === 0;
  const avgPct = empty ? null : Math.min(100, (avg / max) * 100);
  return (
    <div className="space-y-1.5">
      <div className="relative h-14">
        <div className="flex h-full items-end gap-[3px]" role="img" aria-label={`Por dia: ${points.map((p) => `${formatDay(p.day)} ${format(p.value)}`).join(", ")}`}>
          {points.map((p, i) => {
            const pct = empty ? 0 : (p.value / max) * 100;
            const today = i === points.length - 1;
            return (
              <span key={p.day} title={`${formatWeekday(p.day)} ${formatDay(p.day)}: ${format(p.value)}`} className="flex h-full flex-1 items-end">
                <span
                  className={cn("w-full rounded-[3px] transition-opacity", today ? TONE_BG[tone] : "bg-foreground/15", p.value === 0 && "bg-foreground/8")}
                  style={{ height: `${Math.max(pct, 6)}%` }}
                />
              </span>
            );
          })}
        </div>
        {avgPct !== null && (
          <div aria-hidden className="pointer-events-none absolute inset-x-0" style={{ bottom: `${avgPct}%` }}>
            <div className={cn("border-t border-dashed opacity-70", TONE_TEXT[tone])} style={{ borderColor: "currentColor" }} />
            <span className={cn("absolute -top-2 left-0 rounded px-1 text-[9px] leading-4 font-semibold text-white", TONE_BG[tone])}>média</span>
          </div>
        )}
      </div>
      <div className="flex justify-between text-[10px] text-muted tabular-nums">
        <span>{points[0] ? formatDay(points[0].day) : ""}</span>
        <span>hoje</span>
      </div>
    </div>
  );
}

/** Cartão de indicador: rótulo, número grande, detalhe e o gráfico. O cartão inteiro leva à tela do assunto. */
export function KpiCard({
  icon: Icon,
  label,
  value,
  detail,
  href,
  tone = "accent",
  children,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  detail: string;
  href: string;
  tone?: Tone;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="group relative flex flex-col gap-3 overflow-hidden rounded-2xl bg-surface p-5 shadow-sm ring-1 ring-border/50 transition hover:-translate-y-0.5 hover:shadow-md hover:ring-accent/40 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
    >
      <span aria-hidden className={cn("pointer-events-none absolute -top-16 -right-16 size-40 rounded-full opacity-[0.07] blur-2xl", TONE_BG[tone])} />
      <span className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-xs font-medium text-muted">
          <span className={cn("grid size-6 place-items-center rounded-md bg-surface-2", TONE_TEXT[tone])}>
            <Icon className="size-3.5" aria-hidden />
          </span>
          {label}
        </span>
        <ArrowUpRight className="size-4 text-muted transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground" aria-hidden />
      </span>
      <span>
        <span className="block text-3xl font-semibold tracking-tight tabular-nums">{value}</span>
        <span className="block text-xs text-muted">{detail}</span>
      </span>
      <span className="mt-auto">{children}</span>
    </Link>
  );
}

const STATUS_CELL: Record<HealthStatus, { cls: string; label: string }> = {
  ok: { cls: "bg-success/75", label: "Saudável" },
  atencao: { cls: "bg-warning/85", label: "Atenção" },
  critico: { cls: "bg-danger/85", label: "Crítico" },
};

/** Barra única dividida pela situação atual dos ambientes. */
export function StatusSplit({ counts }: { counts: { critico: number; atencao: number; ok: number; sem: number } }) {
  const total = counts.critico + counts.atencao + counts.ok + counts.sem;
  const parts: [keyof typeof counts, string, string][] = [
    ["critico", "bg-danger", "Críticos"],
    ["atencao", "bg-warning", "Em atenção"],
    ["ok", "bg-success", "Saudáveis"],
    ["sem", "bg-foreground/15", "Sem coleta"],
  ];
  return (
    <div className="space-y-2">
      <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-surface-2" role="img" aria-label={parts.map(([k, , l]) => `${counts[k]} ${l.toLowerCase()}`).join(", ")}>
        {total > 0 && parts.map(([k, cls]) => (counts[k] > 0 ? <span key={k} className={cls} style={{ width: `${(counts[k] / total) * 100}%` }} /> : null))}
      </div>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-muted">
        {parts.map(([k, cls, label]) => (
          <li key={k} className="flex items-center gap-1.5">
            <span className={cn("size-1.5 rounded-full", cls)} aria-hidden />
            <span className="truncate">{label}</span>
            <span className="ml-auto font-medium text-foreground tabular-nums">{counts[k]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Mapa de saúde: ambientes nas linhas, dias nas colunas, cor pela pior situação do dia. */
export function HealthHeatmap({ days, rows }: { days: string[]; rows: { id: string; name: string; client: string | null; cells: (HealthStatus | null)[] }[] }) {
  const multiClient = new Set(rows.map((r) => r.client)).size > 1;
  return (
    <div className="space-y-3">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[28rem] border-separate border-spacing-y-1 text-xs">
          <thead>
            <tr className="text-[10px] text-muted">
              <th className="w-[40%] pb-1 text-left font-medium">Ambiente</th>
              {days.map((d, i) => (
                <th key={d} className={cn("pb-1 text-center font-medium capitalize", i === days.length - 1 && "text-foreground")}>
                  <span className="block">{i === days.length - 1 ? "hoje" : formatWeekday(d)}</span>
                  <span className="block font-normal tabular-nums">{formatDay(d)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="group">
                <th scope="row" className="max-w-0 pr-3 text-left font-normal">
                  <Link href={`/monitoramento?env=${r.id}`} className="block truncate text-sm font-medium group-hover:text-accent" title={r.client ? `${r.name} · ${r.client}` : r.name}>
                    {r.name}
                  </Link>
                  {multiClient && r.client && <span className="block truncate text-[10px] text-muted">{r.client}</span>}
                </th>
                {r.cells.map((c, i) => (
                  <td key={days[i]} className="px-0.5">
                    <span
                      title={`${r.name} · ${formatWeekday(days[i])} ${formatDay(days[i])}: ${c ? STATUS_CELL[c].label : "sem coleta"}`}
                      className={cn("mx-auto block h-7 max-w-12 rounded-md", c ? STATUS_CELL[c].cls : "bg-surface-2 ring-1 ring-border/50 ring-inset")}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted">
        {(["ok", "atencao", "critico"] as const).map((s) => (
          <li key={s} className="flex items-center gap-1.5">
            <span className={cn("size-2.5 rounded-sm", STATUS_CELL[s].cls)} aria-hidden />
            {STATUS_CELL[s].label}
          </li>
        ))}
        <li className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-surface-2 ring-1 ring-border/50 ring-inset" aria-hidden />
          Sem coleta
        </li>
        <li className="ml-auto">Pior situação registrada em cada dia</li>
      </ul>
    </div>
  );
}

/** Painel do Início: mesmo visual dos cartões, com título, ação e conteúdo. */
export function DashPanel({ title, subtitle, href, hrefLabel, children, className }: { title: string; subtitle?: string; href?: string; hrefLabel?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("flex flex-col gap-4 rounded-2xl bg-surface p-5 shadow-sm ring-1 ring-border/50", className)}>
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">{title}</h2>
          {subtitle && <p className="text-xs text-muted">{subtitle}</p>}
        </div>
        {href && (
          <Link href={href} className="group inline-flex shrink-0 items-center gap-1 text-xs text-muted transition-colors hover:text-foreground">
            {hrefLabel}
            <ArrowUpRight className="size-3.5 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden />
          </Link>
        )}
      </header>
      {children}
    </section>
  );
}
