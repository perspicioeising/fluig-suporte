import "server-only";
import * as z from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  PAGE_SIZE,
  type CatalogEntry,
  type CatalogExample,
  type CatalogParameter,
  type CatalogSearch,
  ENTRY_KINDS,
} from "./types";

const ENTRY_COLUMNS =
  "id, slug, kind, name, http_method, path, summary, description, min_version, max_version, is_deprecated, compatibility_notes, examples, tags, source_url";

/** Remove caracteres com significado especial em filtros PostgREST / ILIKE. */
function sanitizeTerm(term: string) {
  return term.replace(/[%_*\\,():"]/g, " ").replace(/\s+/g, " ").trim();
}

/** Quebra a busca em termos (até 6): todos precisam aparecer, em qualquer ordem. */
export function searchTerms(q: string | undefined): string[] {
  return sanitizeTerm(q ?? "")
    .split(" ")
    .filter(Boolean)
    .slice(0, 6);
}

/**
 * Colunas de tradução existem? (migration 11 é aplicada manualmente.) Só o "sim" fica guardado:
 * enquanto a migration não existir, cada consulta testa de novo e passa a usar assim que for aplicada.
 */
let translationsAvailable = false;
async function hasTranslations(supabase: Awaited<ReturnType<typeof createClient>>): Promise<boolean> {
  if (translationsAvailable) return true;
  const probe = await supabase.from("catalog_entries").select("summary_pt").limit(1);
  translationsAvailable = !probe.error;
  return translationsAvailable;
}

export async function searchEntries({ q, kind, method, topic, group, page, por }: CatalogSearch) {
  const supabase = await createClient();
  const pt = await hasTranslations(supabase);
  const size = por ?? PAGE_SIZE;

  let query = supabase
    .from("catalog_entries")
    .select(pt ? `${ENTRY_COLUMNS}, summary_pt` : ENTRY_COLUMNS, { count: "exact" })
    .order("name", { ascending: true })
    .range((page - 1) * size, page * size - 1);

  if (kind) query = query.eq("kind", kind);
  if (method) query = query.eq("http_method", method);
  if (topic) query = query.contains("topics", [topic]);
  if (group) query = query.contains("tags", [group]);

  // ilike ignora maiúsculas/minúsculas; cada termo pode estar no nome, caminho ou resumo.
  for (const term of searchTerms(q)) {
    const pattern = `%${term}%`;
    query = query.or(`name.ilike.${pattern},path.ilike.${pattern},summary.ilike.${pattern}${pt ? `,summary_pt.ilike.${pattern}` : ""}`);
  }

  const { data, count, error } = await query;
  if (error) throw new Error("Não foi possível consultar o catálogo.");

  return {
    entries: (data ?? []) as unknown as CatalogEntry[],
    total: count ?? 0,
  };
}

/**
 * Opções dos filtros. Grupos = primeiro grupo oficial (tag) das entradas do tipo escolhido
 * (API/serviço/classe). Assuntos dependem da migration 0007: sem a coluna, o filtro some.
 */
/** Entradas por tipo, total e depreciadas (cartões e abas do catálogo). */
export async function getKindCounts(): Promise<{ total: number; deprecated: number; byKind: Record<(typeof ENTRY_KINDS)[number], number> }> {
  const supabase = await createClient();
  const head = () => supabase.from("catalog_entries").select("id", { count: "exact", head: true });
  const [all, deprecated, ...kinds] = await Promise.all([head(), head().eq("is_deprecated", true), ...ENTRY_KINDS.map((k) => head().eq("kind", k))]);
  return {
    total: all.count ?? 0,
    deprecated: deprecated.count ?? 0,
    byKind: Object.fromEntries(ENTRY_KINDS.map((k, i) => [k, kinds[i].count ?? 0])) as Record<(typeof ENTRY_KINDS)[number], number>,
  };
}

export async function getFacets(kind: CatalogSearch["kind"]) {
  const supabase = await createClient();

  let groups: string[] = [];
  if (kind) {
    const { data } = await supabase.from("catalog_entries").select("tags").eq("kind", kind).limit(1000);
    groups = [...new Set((data ?? []).map((r) => (r.tags as string[])[0]).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b, "pt-BR", { sensitivity: "base" }),
    );
  }

  const topicProbe = await supabase.from("catalog_entries").select("topics").limit(1);
  return { groups, topicsAvailable: !topicProbe.error };
}

export async function getEntry(id: string) {
  // id vem da URL: valida antes de consultar.
  if (!z.uuid().safeParse(id).success) return null;

  const supabase = await createClient();
  const pt = await hasTranslations(supabase);

  const [entryRes, paramsRes] = await Promise.all([
    supabase.from("catalog_entries").select(pt ? `${ENTRY_COLUMNS}, summary_pt, description_pt` : ENTRY_COLUMNS).eq("id", id).maybeSingle(),
    supabase
      .from("catalog_parameters")
      .select(`id, direction, location, name, data_type, is_required, description, example, position${pt ? ", description_pt" : ""}`)
      .eq("entry_id", id)
      .order("position", { ascending: true }),
  ]);

  if (entryRes.error) throw new Error("Não foi possível consultar a entrada.");
  if (!entryRes.data) return null;

  return {
    entry: entryRes.data as unknown as CatalogEntry,
    parameters: (paramsRes.data ?? []) as unknown as CatalogParameter[],
  };
}

/** Aceita apenas exemplos bem formados (examples é jsonb livre). */
export function parseExamples(raw: unknown): CatalogExample[] {
  const parsed = z
    .array(
      z.object({
        title: z.string().optional(),
        language: z.string().optional(),
        code: z.string(),
      }),
    )
    .safeParse(raw);
  return parsed.success ? parsed.data : [];
}
