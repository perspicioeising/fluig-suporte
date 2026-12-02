import * as z from "zod";
import { TOPIC_IDS } from "./topics";

export const ENTRY_KINDS = ["rest_new", "rest_old", "soap", "sdk"] as const;
export const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
export type HttpMethod = (typeof HTTP_METHODS)[number];

export type EntryKind = (typeof ENTRY_KINDS)[number];

export const KIND_LABELS: Record<EntryKind, string> = {
  rest_new: "REST (novo)",
  rest_old: "REST (antigo)",
  soap: "SOAP",
  sdk: "SDK",
};

export type CatalogEntry = {
  id: string;
  slug: string;
  kind: EntryKind;
  name: string;
  http_method: string | null;
  path: string | null;
  summary: string | null;
  description: string | null;
  /** Tradução automática (migration 11); ausente se ainda não traduzido ou já em português. */
  summary_pt?: string | null;
  description_pt?: string | null;
  min_version: string | null;
  max_version: string | null;
  is_deprecated: boolean;
  compatibility_notes: string | null;
  examples: unknown;
  tags: string[];
  source_url: string;
};

export type CatalogParameter = {
  id: string;
  direction: "input" | "output";
  location: string;
  name: string;
  data_type: string | null;
  is_required: boolean;
  description: string | null;
  description_pt?: string | null;
  example: string | null;
  position: number;
};

export type CatalogExample = {
  title?: string;
  language?: string;
  code: string;
};

/** Opções de registros por página do catálogo. */
export const PAGE_SIZES = [10, 20, 50, 100] as const;

/** Valida os parâmetros de busca vindos da URL (entrada não confiável). */
export const CatalogSearchSchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  kind: z.enum(ENTRY_KINDS).optional().catch(undefined),
  method: z.enum(HTTP_METHODS).optional().catch(undefined),
  topic: z.enum(TOPIC_IDS).optional().catch(undefined),
  group: z.string().trim().max(120).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
  /** Registros por página (?por=). Valor fora da lista é descartado. */
  por: z.coerce
    .number()
    .int()
    .refine((n) => (PAGE_SIZES as readonly number[]).includes(n))
    .optional()
    .catch(undefined),
});

export type CatalogSearch = z.infer<typeof CatalogSearchSchema>;

export const PAGE_SIZE = 20;
/** Cookie com a quantidade por página escolhida pelo usuário (lido no servidor, sem "pulo" na tela). */
export const PAGE_SIZE_COOKIE = "fis-catalogo-por";
/** sessionStorage com a última busca do catálogo (para voltar do detalhe com os mesmos filtros). */
export const LAST_SEARCH_KEY = "fis:catalogo-ultima-busca";

/** Quantidade por página efetiva: a da URL, a guardada no cookie ou o padrão. */
export function resolvePageSize(fromUrl: number | undefined, fromCookie: string | undefined): number {
  if (fromUrl) return fromUrl;
  const n = Number(fromCookie);
  return (PAGE_SIZES as readonly number[]).includes(n) ? n : PAGE_SIZE;
}

/** Monta /catalogo?... com os filtros, a página e a quantidade por página. */
export function catalogHref(search: {
  q?: string;
  kind?: string;
  method?: string;
  topic?: string;
  group?: string;
  page?: number;
  por?: number;
}): string {
  const params = new URLSearchParams();
  for (const key of ["q", "kind", "method", "topic", "group"] as const) {
    const value = search[key]?.trim();
    if (value) params.set(key, value);
  }
  if (search.page && search.page > 1) params.set("page", String(search.page));
  // O padrão fica fora da URL; a escolha também vai para o cookie, então os dois concordam.
  if (search.por && search.por !== PAGE_SIZE) params.set("por", String(search.por));
  const qs = params.toString();
  return qs ? `/catalogo?${qs}` : "/catalogo";
}
