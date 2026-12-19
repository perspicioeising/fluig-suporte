import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ClipboardCheck, ThumbsDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { getPlatformRole } from "@/lib/platform";
import { loadReview, REVIEW_PAGE_SIZE } from "../queries";
import { REASON_LABEL, ReviewFiltersSchema, STATUS_LABEL, STATUSES, SURFACES, SURFACE_LABEL, type ReviewFilters } from "../schemas";
import { ExportTestCasesButton, ReviewItem } from "./review-item";

type RawSearchParams = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const BASE = "/interno/avaliacoes";

/** Link de filtro: troca um parâmetro e volta para a página 1. */
function href(filters: ReviewFilters, patch: Partial<Record<keyof ReviewFilters, string | undefined>>) {
  const p = new URLSearchParams();
  const merged = { tela: filters.tela, nota: filters.nota, status: filters.status, motivo: filters.motivo, pagina: undefined as string | undefined, ...patch };
  for (const [k, v] of Object.entries(merged)) if (v) p.set(k, String(v));
  const qs = p.toString();
  return qs ? `${BASE}?${qs}` : BASE;
}

function Chip({ to, active, children }: { to: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={to}
      scroll={false}
      aria-current={active ? "true" : undefined}
      className={cn("rounded-full px-2.5 py-1 text-xs transition-colors", active ? "bg-primary text-primary-foreground" : "bg-surface-2 text-muted hover:text-foreground")}
    >
      {children}
    </Link>
  );
}

/**
 * Revisão das avaliações (equipe da plataforma): métricas dos últimos 30 dias por tela, motivos das
 * ruins e a fila, com filtros na URL. Conteúdo já anonimizado na gravação; retenção de 90 dias.
 */
export async function FeedbackReview({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  await connection();
  if (!(await getPlatformRole())) notFound();
  const raw = await searchParams;
  const filters = ReviewFiltersSchema.parse({ tela: first(raw.tela), nota: first(raw.nota), status: first(raw.status), motivo: first(raw.motivo), pagina: first(raw.pagina) });
  const data = await loadReview(filters);

  if (!data.ok) return <p className="rounded-xl bg-surface p-5 text-sm text-muted shadow-sm">{data.reason}</p>;
  const pages = Math.max(1, Math.ceil(data.count / REVIEW_PAGE_SIZE));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold tracking-wide text-muted uppercase">Interno</p>
          <h1 className="text-2xl font-semibold tracking-tight">Avaliações das respostas</h1>
          <p className="mt-1 text-sm text-muted">
            O que os usuários acharam das respostas da IA, de todos os clientes. Conteúdo anonimizado na gravação e guardado por 90 dias.
          </p>
        </div>
        <ExportTestCasesButton />
      </div>

      {/* Métricas (30 dias) */}
      <div className="grid gap-3 @md/main:grid-cols-2 @5xl/main:grid-cols-4">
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
              {s.total} avaliação(ões) · {s.bad} ruim(ns) · 30 dias
            </p>
          </div>
        ))}
        <div className="rounded-xl bg-surface p-4 shadow-sm">
          <p className="flex items-center gap-1.5 text-sm text-muted">
            <ClipboardCheck className="size-4" aria-hidden /> Para revisar
          </p>
          <p className={cn("mt-1.5 text-[28px] font-semibold leading-none tracking-tight tabular-nums", data.pending > 0 && "text-warning")}>{data.pending}</p>
          <p className="mt-2 text-xs text-muted">avaliações ruins ainda sem revisão</p>
          <Link href={href(filters, { nota: "ruim", status: "novo" })} className="mt-1 inline-block text-xs text-accent hover:underline">
            Ver a fila
          </Link>
        </div>
      </div>

      {data.stats.reasons.length > 0 && (
        <div className="rounded-xl bg-surface p-4 shadow-sm">
          <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
            <ThumbsDown className="size-4 text-danger" aria-hidden /> Motivos das respostas ruins (30 dias)
          </p>
          <ul className="space-y-1.5">
            {data.stats.reasons.map((r) => {
              const max = data.stats.reasons[0].count;
              return (
                <li key={r.reason}>
                  <Link href={href(filters, { nota: "ruim", motivo: filters.motivo === r.reason ? undefined : r.reason })} className="group flex items-center gap-3 text-sm">
                    <span className={cn("w-56 shrink-0 truncate", filters.motivo === r.reason ? "font-semibold text-foreground" : "text-muted group-hover:text-foreground")}>{REASON_LABEL[r.reason]}</span>
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                      <span className="block h-full rounded-full bg-danger/70" style={{ width: `${(r.count / max) * 100}%` }} />
                    </span>
                    <span className="w-8 text-right tabular-nums text-muted">{r.count}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Filtros */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted">Tela</span>
          <Chip to={href(filters, { tela: undefined })} active={!filters.tela}>Todas</Chip>
          {SURFACES.map((s) => (
            <Chip key={s} to={href(filters, { tela: s })} active={filters.tela === s}>{SURFACE_LABEL[s]}</Chip>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted">Nota</span>
          <Chip to={href(filters, { nota: undefined })} active={!filters.nota}>Todas</Chip>
          <Chip to={href(filters, { nota: "boa" })} active={filters.nota === "boa"}>Boas</Chip>
          <Chip to={href(filters, { nota: "ruim" })} active={filters.nota === "ruim"}>Ruins</Chip>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted">Status</span>
          <Chip to={href(filters, { status: undefined })} active={!filters.status}>Todos</Chip>
          {STATUSES.map((s) => (
            <Chip key={s} to={href(filters, { status: s })} active={filters.status === s}>{STATUS_LABEL[s]}</Chip>
          ))}
        </div>
      </div>

      {data.items.length === 0 ? (
        <div className="rounded-xl bg-surface p-8 text-center shadow-sm">
          <ClipboardCheck className="mx-auto size-6 text-muted" aria-hidden />
          <p className="mt-2 font-medium">Nenhuma avaliação com estes filtros</p>
          <p className="mt-1 text-sm text-muted">As avaliações aparecem aqui quando alguém usa 👍/👎 no assistente, na Análise do log ou no catálogo.</p>
        </div>
      ) : (
        <ul className="space-y-2">
          {data.items.map((item) => (
            <ReviewItem key={item.id} item={item} />
          ))}
        </ul>
      )}

      {pages > 1 && (
        <nav className="flex items-center justify-between text-sm" aria-label="Páginas">
          <span className="text-muted tabular-nums">
            Página {filters.pagina} de {pages} · {data.count} avaliação(ões)
          </span>
          <span className="flex gap-2">
            {filters.pagina > 1 && (
              <Link href={href(filters, { pagina: String(filters.pagina - 1) })} className="rounded-lg bg-surface-2 px-3 py-1.5 hover:bg-border/70">
                Anterior
              </Link>
            )}
            {filters.pagina < pages && (
              <Link href={href(filters, { pagina: String(filters.pagina + 1) })} className="rounded-lg bg-surface-2 px-3 py-1.5 hover:bg-border/70">
                Próxima
              </Link>
            )}
          </span>
        </nav>
      )}
    </div>
  );
}
