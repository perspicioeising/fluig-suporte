import type { ReviewFilters } from "./schemas";

const BASE = "/interno/avaliacoes";

/** URL da revisão com os filtros atuais trocados por `patch` (sempre volta para a página 1). */
export function reviewHref(filters: ReviewFilters, patch: Partial<Record<"status" | "tela" | "nota" | "motivo" | "q" | "origem" | "pagina", string | undefined>>) {
  const merged: Record<string, string | undefined> = {
    status: filters.status === "novo" ? undefined : filters.status,
    tela: filters.tela,
    nota: filters.nota,
    motivo: filters.motivo,
    q: filters.q,
    origem: filters.origem,
    pagina: undefined,
    ...patch,
  };
  if (merged.status === "novo") merged.status = undefined;
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
  const qs = p.toString();
  return qs ? `${BASE}?${qs}` : BASE;
}
