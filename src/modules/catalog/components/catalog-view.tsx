import { cookies } from "next/headers";
import { getFacets } from "../queries";
import { CatalogSearchSchema, PAGE_SIZE_COOKIE, resolvePageSize } from "../types";
import { CatalogFilters } from "./catalog-filters";
import { CatalogResults } from "./catalog-results";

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

  const facets = await getFacets(search.kind);

  return (
    <section className="space-y-3 rounded-xl bg-surface p-4 shadow-sm">
      <CatalogFilters search={search} groups={facets.groups} topicsAvailable={facets.topicsAvailable} />
      <CatalogResults search={search} />
    </section>
  );
}
