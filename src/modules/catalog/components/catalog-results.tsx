import Link from "next/link";
import { ChevronLeft, ChevronRight, SearchX, Send } from "lucide-react";
import { buildTesterHref } from "@/modules/builder/tester-link";
import { searchEntries } from "../queries";
import { PAGE_SIZE, catalogHref, type CatalogSearch } from "../types";
import { KindBadge, KindIcon, MethodBadge } from "./kind-badge";
import { PageSizeSelect } from "./page-size-select";

const pageHref = (search: CatalogSearch, page: number) => catalogHref({ ...search, page });

export async function CatalogResults({ search }: { search: CatalogSearch }) {
  const { entries, total } = await searchEntries(search);
  const size = search.por ?? PAGE_SIZE;
  const totalPages = Math.max(1, Math.ceil(total / size));

  if (entries.length === 0) {
    const filtered = Boolean(search.q || search.kind || search.method || search.topic || search.group);
    return (
      <div className="py-10 text-center">
        <SearchX className="mx-auto size-6 text-muted" aria-hidden />
        <p className="mt-2 font-medium">{filtered ? "Nenhuma entrada com estes filtros" : "O catálogo ainda está vazio"}</p>
        <p className="mt-1 text-sm text-muted">
          {filtered ? "Troque a busca, o tipo ou os filtros." : "As entradas chegam pela importação da documentação oficial."}
        </p>
        {/* Buscou um caminho que não está documentado: oferece chamar direto. */}
        {search.q?.startsWith("/") && (
          <Link
            href={buildTesterHref({ method: "GET", path: search.q, query: [], headers: [], bodyType: "none", body: "" }).href}
            className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            <Send className="size-4" aria-hidden />
            Chamar este caminho
          </Link>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted tabular-nums" role="status">
          {total.toLocaleString("pt-BR")} {total === 1 ? "entrada" : "entradas"}
        </p>
        <PageSizeSelect value={size} />
      </div>
      <ul className="space-y-1.5">
        {entries.map((entry) => (
          <li key={entry.id}>
            <Link
              href={`/catalogo/${entry.id}`}
              className="group flex items-center gap-3 rounded-xl px-3 py-2.5 ring-1 ring-border/50 transition-colors hover:ring-border"
            >
              <KindIcon kind={entry.kind} />
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 items-center gap-2">
                  <MethodBadge method={entry.http_method} className="shrink-0 px-1.5 text-[11px]" />
                  <span className="truncate text-sm font-medium">{entry.name}</span>
                  {entry.is_deprecated && (
                    <span className="shrink-0 rounded-full bg-danger/10 px-2 py-0.5 text-[11px] font-medium text-danger ring-1 ring-danger/25">Depreciado</span>
                  )}
                </span>
                {entry.path && <span className="block truncate font-mono text-[11px] text-muted" title={entry.path}>{entry.path}</span>}
                {entry.summary && <span className="block truncate text-xs text-muted">{entry.summary_pt || entry.summary}</span>}
              </span>
              <span className="hidden shrink-0 @2xl/main:inline">
                <KindBadge kind={entry.kind} />
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted transition group-hover:translate-x-0.5" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
      {totalPages > 1 && (
        <nav aria-label="Páginas" className="flex items-center justify-between pt-1 text-sm">
          <span className="text-muted tabular-nums">
            Página {search.page} de {totalPages} · {total.toLocaleString("pt-BR")} {total === 1 ? "entrada" : "entradas"}
          </span>
          <span className="flex gap-2">
            {search.page > 1 && (
              <Link href={pageHref(search, search.page - 1)} className="inline-flex items-center gap-1 rounded-lg bg-surface-2 px-3 py-1.5 hover:bg-border/70">
                <ChevronLeft className="size-4" aria-hidden /> Anterior
              </Link>
            )}
            {search.page < totalPages && (
              <Link href={pageHref(search, search.page + 1)} className="inline-flex items-center gap-1 rounded-lg bg-surface-2 px-3 py-1.5 hover:bg-border/70">
                Próxima <ChevronRight className="size-4" aria-hidden />
              </Link>
            )}
          </span>
        </nav>
      )}
    </div>
  );
}
