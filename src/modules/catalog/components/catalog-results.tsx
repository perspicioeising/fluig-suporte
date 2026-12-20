import Link from "next/link";
import { SearchX } from "lucide-react";
import { searchEntries } from "../queries";
import { PAGE_SIZE, catalogHref, type CatalogSearch } from "../types";
import { KindBadge, MethodBadge } from "./kind-badge";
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
      <ul className="divide-y divide-border/60 rounded-xl ring-1 ring-border/60">
        {entries.map((entry) => (
          <li key={entry.id}>
            <Link href={`/catalogo/${entry.id}`} className="block space-y-1 px-4 py-3 transition-colors hover:bg-accent/5">
              <div className="flex flex-wrap items-center gap-2">
                <MethodBadge method={entry.http_method} />
                <span className="font-medium">{entry.name}</span>
                <KindBadge kind={entry.kind} />
                {entry.is_deprecated && (
                  <span className="rounded-full bg-danger/10 px-2 py-0.5 text-[11px] font-medium text-danger ring-1 ring-danger/25">Depreciado</span>
                )}
              </div>
              {entry.path && <p className="font-mono text-xs break-all text-muted">{entry.path}</p>}
              {entry.summary && <p className="text-sm text-muted">{entry.summary_pt || entry.summary}</p>}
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
              <Link href={pageHref(search, search.page - 1)} className="rounded-lg bg-surface-2 px-3 py-1.5 hover:bg-border/70">
                Anterior
              </Link>
            )}
            {search.page < totalPages && (
              <Link href={pageHref(search, search.page + 1)} className="rounded-lg bg-surface-2 px-3 py-1.5 hover:bg-border/70">
                Próxima
              </Link>
            )}
          </span>
        </nav>
      )}
    </div>
  );
}
