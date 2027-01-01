import * as z from "zod";

/** Origens dos documentos da base, pelo endereço (a "ajuda" é o que não casa com nenhuma). */
export const ORIGINS = {
  todas: { label: "Todas", short: "Todas", pattern: null },
  tdn: { label: "TDN", short: "TDN", pattern: "%tdn.totvs.com%" },
  central: { label: "Central de Atendimento", short: "Central", pattern: "%centraldeatendimento.totvs.com%" },
  api: { label: "api.fluig.com", short: "API", pattern: "%api.fluig.com%" },
  skills: { label: "Agent Skills", short: "Skills", pattern: "%github.com%" },
  ajuda: { label: "Ajuda do Fluig Hubble", short: "Ajuda", pattern: null },
} as const;
export type Origin = keyof typeof ORIGINS;
export const ORIGIN_KEYS = Object.keys(ORIGINS) as Origin[];
export const KNOWN_PATTERNS = Object.values(ORIGINS).flatMap((o) => (o.pattern ? [o.pattern] : []));

export const SORTS = { titulo: "Título (A–Z)", recentes: "Importados mais recentes" } as const;
export type Sort = keyof typeof SORTS;

/** Entrada da URL é não confiável: valores inválidos voltam ao padrão. */
export const KbParamsSchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  origem: z.enum(ORIGIN_KEYS as [Origin, ...Origin[]]).catch("todas"),
  ordem: z.enum(Object.keys(SORTS) as [Sort, ...Sort[]]).catch("titulo"),
  pagina: z.coerce.number().int().min(1).max(1000).catch(1),
  doc: z.uuid().optional().catch(undefined),
});
export type KbParams = z.infer<typeof KbParamsSchema>;

export const KB_BASE = "/interno/base-conhecimento";

/** URL da base com os parâmetros atuais trocados por `patch` (troca de filtro volta à página 1). */
export function kbHref(params: Partial<KbParams>, patch: Partial<Record<keyof KbParams, string | number | undefined>> = {}): string {
  const merged = { q: params.q, origem: params.origem, ordem: params.ordem, pagina: undefined as number | string | undefined, doc: undefined as string | undefined, ...patch };
  const sp = new URLSearchParams();
  if (merged.q) sp.set("q", String(merged.q));
  if (merged.origem && merged.origem !== "todas") sp.set("origem", String(merged.origem));
  if (merged.ordem && merged.ordem !== "titulo") sp.set("ordem", String(merged.ordem));
  if (merged.pagina && Number(merged.pagina) > 1) sp.set("pagina", String(merged.pagina));
  if (merged.doc) sp.set("doc", String(merged.doc));
  const s = sp.toString();
  return s ? `${KB_BASE}?${s}` : KB_BASE;
}

export function originOf(url: string): Exclude<Origin, "todas"> {
  if (url.includes("centraldeatendimento.totvs.com")) return "central";
  if (url.includes("tdn.totvs.com")) return "tdn";
  if (url.includes("api.fluig.com")) return "api";
  if (url.includes("github.com")) return "skills";
  return "ajuda";
}
