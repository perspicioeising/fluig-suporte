import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Bot, ClipboardCheck, ThumbsDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { getPlatformRole } from "@/lib/platform";
import { loadReview, REVIEW_PAGE_SIZE } from "../queries";
import { REASON_LABEL, ReviewFiltersSchema, STATUS_TABS, STATUS_TAB_LABEL, SURFACE_LABEL } from "../schemas";
import { ExportTestCasesButton, ReviewItem } from "./review-item";
import { ReviewToolbar } from "./review-toolbar";
import { reviewHref } from "../review-href";

type RawSearchParams = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * Revisão das avaliações (equipe da plataforma): métricas dos últimos 30 dias por tela, motivos das
 * ruins e a fila em abas por status, com busca e filtros na URL. Conteúdo já anonimizado na gravação;
 * retenção de 90 dias.
 */
export async function FeedbackReview({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  await connection();
  if (!(await getPlatformRole())) notFound();
  const raw = await searchParams;
  const filters = ReviewFiltersSchema.parse({
    status: first(raw.status),
    tela: first(raw.tela),
    nota: first(raw.nota),
    motivo: first(raw.motivo),
    q: first(raw.q),
    origem: first(raw.origem),
    pagina: first(raw.pagina),
  });
  const data = await loadReview(filters);

  if (!data.ok) return <p className="rounded-xl bg-surface p-5 text-sm text-muted shadow-sm">{data.reason}</p>;
  const pages = Math.max(1, Math.ceil(data.count / REVIEW_PAGE_SIZE));
  const maxReason = data.stats.reasons[0]?.count ?? 1;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold tracking-wide text-muted uppercase">Equipe da plataforma</p>
          <h1 className="text-2xl font-semibold tracking-tight">Avaliações das respostas</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            O 👍/👎 dos usuários de todos os clientes. Revise os 👎 e corrija a causa (base, busca ou prompt). Marque como caso de teste só as
            perguntas de referência (certas ou erradas) que devem continuar certas a cada mudança: o <code>npm run avaliar</code> refaz essas perguntas e
            aponta o que piorou. Conteúdo anonimizado e guardado por 90 dias.
          </p>
        </div>
        <ExportTestCasesButton />
      </div>

      {/* Métricas (30 dias) */}
      <div className="grid gap-3 @5xl/main:grid-cols-[2fr_1fr]">
        <div className="grid gap-3 @md/main:grid-cols-2 @6xl/main:grid-cols-4">
          {data.stats.bySurface.map((s) => (
            <div key={s.surface} className="rounded-xl bg-surface p-4 shadow-sm">
              <p className="text-sm text-muted">{SURFACE_LABEL[s.surface]}</p>
              <p className="mt-1.5 text-[28px] font-semibold leading-none tracking-tight tabular-nums">
                {s.goodPct === null ? "—" : `${Math.round(s.goodPct)}%`}
                <span className="ml-1.5 text-xs font-normal text-muted">boas</span>
              </p>
              <div className="mt-3 flex h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                <span className="bg-success" style={{ width: `${s.total ? (s.good / s.total) * 100 : 0}%` }} />
                <span className="bg-danger" style={{ width: `${s.total ? (s.bad / s.total) * 100 : 0}%` }} />
              </div>
              <p className="mt-2 text-xs text-muted tabular-nums">
                {s.good} 👍 · {s.bad} 👎 · 30 dias
              </p>
            </div>
          ))}
        </div>
        <div className="rounded-xl bg-surface p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              <ThumbsDown className="size-4 text-danger" aria-hidden /> Por que foram ruins
            </p>
            <span className="flex flex-wrap items-center gap-3">
              <Link
                href={reviewHref(filters, { status: "novo", origem: "automatico", nota: undefined, motivo: undefined })}
                className={cn("inline-flex items-center gap-1 text-xs", data.gaps > 0 ? "font-medium text-warning" : "text-muted")}
                title="Respostas em que o Fluig Hubble disse que a documentação importada não tem a informação (30 dias)"
              >
                <Bot className="size-3.5" aria-hidden />
                {data.gaps} lacuna(s)
              </Link>
              <Link href={reviewHref(filters, { status: "novo", nota: "ruim", motivo: undefined })} className={cn("inline-flex items-center gap-1 text-xs", data.pending > 0 ? "font-medium text-warning" : "text-muted")}>
                <ClipboardCheck className="size-3.5" aria-hidden />
                {data.pending} para revisar
              </Link>
            </span>
          </div>
          {data.stats.reasons.length === 0 ? (
            <p className="mt-3 text-xs text-muted">Nenhuma resposta ruim com motivo nos últimos 30 dias.</p>
          ) : (
            <ul className="mt-2.5 space-y-1.5">
              {data.stats.reasons.map((r) => (
                <li key={r.reason}>
                  <Link
                    href={reviewHref(filters, { nota: "ruim", motivo: filters.motivo === r.reason ? undefined : r.reason })}
                    className="group grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-xs"
                    title="Filtrar por este motivo"
                  >
                    <span className={cn("truncate", filters.motivo === r.reason ? "font-semibold text-foreground" : "text-muted group-hover:text-foreground")}>{REASON_LABEL[r.reason]}</span>
                    <span className="tabular-nums text-muted">{r.count}</span>
                    <span className="col-span-2 h-1 overflow-hidden rounded-full bg-surface-2">
                      <span className="block h-full rounded-full bg-danger/70" style={{ width: `${(r.count / maxReason) * 100}%` }} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Fila */}
      <section className="space-y-3 rounded-xl bg-surface p-4 shadow-sm">
        <nav className="-mx-1 flex flex-wrap gap-1 border-b border-border/60 pb-2" aria-label="Status das avaliações">
          {STATUS_TABS.map((s) => {
            const active = filters.status === s;
            return (
              <Link
                key={s}
                href={reviewHref(filters, { status: s })}
                scroll={false}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm transition-colors",
                  active ? "bg-surface-2 font-medium text-foreground" : "text-muted hover:bg-surface-2/60 hover:text-foreground",
                )}
              >
                {STATUS_TAB_LABEL[s]}
                <span className={cn("rounded-full px-1.5 text-[11px] tabular-nums", active ? "bg-primary text-primary-foreground" : "bg-surface-2 text-muted", s === "novo" && data.counts.novo > 0 && !active && "bg-warning/15 text-warning")}>
                  {data.counts[s]}
                </span>
              </Link>
            );
          })}
        </nav>

        <ReviewToolbar key={`${filters.q ?? ""}|${filters.status}`} filters={filters} />

        {data.items.length === 0 ? (
          <div className="py-10 text-center">
            <ClipboardCheck className="mx-auto size-6 text-muted" aria-hidden />
            <p className="mt-2 font-medium">{filters.status === "novo" ? "Nada para revisar com estes filtros" : "Nenhuma avaliação com estes filtros"}</p>
            <p className="mt-1 text-sm text-muted">As avaliações chegam quando alguém usa 👍/👎 no assistente, na Análise do log ou no catálogo.</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {data.items.map((item) => (
              <ReviewItem key={item.id} item={item} />
            ))}
          </ul>
        )}

        {pages > 1 && (
          <nav className="flex items-center justify-between pt-1 text-sm" aria-label="Páginas">
            <span className="text-muted tabular-nums">
              Página {filters.pagina} de {pages} · {data.count} avaliação(ões)
            </span>
            <span className="flex gap-2">
              {filters.pagina > 1 && (
                <Link href={reviewHref(filters, { pagina: String(filters.pagina - 1) })} className="rounded-lg bg-surface-2 px-3 py-1.5 hover:bg-border/70">
                  Anterior
                </Link>
              )}
              {filters.pagina < pages && (
                <Link href={reviewHref(filters, { pagina: String(filters.pagina + 1) })} className="rounded-lg bg-surface-2 px-3 py-1.5 hover:bg-border/70">
                  Próxima
                </Link>
              )}
            </span>
          </nav>
        )}
      </section>
    </div>
  );
}
