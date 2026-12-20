import { cookies } from "next/headers";
import Link from "next/link";
import { Library } from "lucide-react";
import { getFacets, getKindCounts } from "../queries";
import { KIND_ICON, KindIcon } from "./kind-badge";
import { ENTRY_KINDS, KIND_LABELS, catalogHref } from "../types";
import { CatalogSearchSchema, PAGE_SIZE_COOKIE, resolvePageSize } from "../types";
import { CatalogFilters } from "./catalog-filters";
import { CatalogResults } from "./catalog-results";
import { CatalogSectionTabs } from "./catalog-section-tabs";

type RawSearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Lê e valida a URL uma única vez e distribui o estado para filtros e lista. A quantidade por
 * página vem da URL ou, sem ela, do cookie com a última escolha do usuário.
 */
export async function CatalogView({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const [raw, jar] = await Promise.all([searchParams, cookies()]);
  const parsed = CatalogSearchSchema.parse({
    q: first(raw.q),
    kind: first(raw.kind),
    method: first(raw.method),
    topic: first(raw.topic),
    group: first(raw.group),
    page: first(raw.page),
    por: first(raw.por),
  });
  const search = { ...parsed, por: resolvePageSize(parsed.por, jar.get(PAGE_SIZE_COOKIE)?.value) };

  const [facets, counts] = await Promise.all([getFacets(search.kind), getKindCounts()]);
  const int = (n: number) => n.toLocaleString("pt-BR");

  return (
    <div className="space-y-5">
      <CatalogSectionTabs />
      <div>
        <p className="text-[11px] font-semibold tracking-wide text-muted uppercase">Documentação oficial</p>
        <h1 className="text-2xl font-semibold tracking-tight">Catálogo de APIs</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          APIs REST, serviços SOAP e classes do SDK do Fluig importados de api.fluig.com e do Javadoc. Abra uma entrada para ver a documentação, gerar
          o código ou testar no ambiente do cabeçalho.
        </p>
      </div>

      <div className="grid gap-3 @5xl/main:grid-cols-[2fr_1fr]">
        <div className="grid gap-3 @md/main:grid-cols-2 @6xl/main:grid-cols-4">
          {ENTRY_KINDS.map((k) => (
            <Link
              key={k}
              href={catalogHref({ ...search, kind: k, group: undefined, page: 1 })}
              className="rounded-xl bg-surface p-4 shadow-sm ring-1 ring-transparent transition hover:ring-border"
              title={`Ver só ${KIND_LABELS[k]}`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-sm text-muted">{KIND_LABELS[k]}</p>
                <KindIcon kind={k} size="sm" />
              </div>
              <p className="mt-1.5 text-[28px] leading-none font-semibold tracking-tight tabular-nums">{int(counts.byKind[k])}</p>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                <span className="block h-full rounded-full" style={{ width: `${counts.total ? (counts.byKind[k] / counts.total) * 100 : 0}%`, background: KIND_ICON[k].color }} />
              </div>
              <p className="mt-2 text-xs text-muted tabular-nums">{counts.total ? Math.round((counts.byKind[k] / counts.total) * 100) : 0}% do catálogo</p>
            </Link>
          ))}
        </div>
        <div className="rounded-xl bg-surface p-4 shadow-sm">
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <Library className="size-4 text-accent" aria-hidden /> Todo o catálogo
          </p>
          <dl className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <dt className="text-xs text-muted">Entradas</dt>
              <dd className="text-xl font-semibold tabular-nums">{int(counts.total)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Depreciadas</dt>
              <dd className="text-xl font-semibold tabular-nums">{int(counts.deprecated)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Fontes</dt>
              <dd className="text-sm font-medium">api.fluig.com e Javadoc</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Tipos</dt>
              <dd className="text-sm font-medium">REST, SOAP e SDK</dd>
            </div>
          </dl>
        </div>
      </div>

      <section className="space-y-3 rounded-xl bg-surface p-4 shadow-sm">
        <CatalogFilters search={search} groups={facets.groups} topicsAvailable={facets.topicsAvailable} counts={{ "": counts.total, ...counts.byKind }} />
        <CatalogResults search={search} />
      </section>
    </div>
  );
}
