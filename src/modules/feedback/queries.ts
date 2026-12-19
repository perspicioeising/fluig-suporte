import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { STATUSES, type FeedbackStatus, type Reason, type ReviewFilters, type StatusTab, type Surface } from "./schemas";
import { summarize, type StatRow } from "./stats";

export const REVIEW_PAGE_SIZE = 20;

export type FeedbackItem = {
  id: string;
  surface: Surface;
  rating: number;
  reason: Reason | null;
  comment: string | null;
  question: string | null;
  answer: string | null;
  sources: { title?: string; url?: string }[];
  status: FeedbackStatus;
  origin: "usuario" | "automatico";
  meta: { build?: string | null; prompt?: string | null; kb?: string | null };
  review_note: string | null;
  created_at: string;
  workspace: string | null;
};

type Row = Omit<FeedbackItem, "workspace"> & { workspace?: { name: string } | { name: string }[] | null };

const MISSING = "A avaliação ainda não está ativa: aplique a migration 20261219000023_ai_feedback.sql.";

/** Texto da busca seguro para o filtro .or() do PostgREST (vírgula, parênteses e curingas fora). */
const searchTerm = (q: string | undefined) => q?.replace(/[%_,()*\\]/g, " ").replace(/\s+/g, " ").trim() || null;

/** O mínimo do construtor de consulta do PostgREST que os filtros usam (os métodos devolvem o próprio construtor). */
type Filterable = { eq(column: string, value: unknown): Filterable; or(filters: string): Filterable };

/** Aplica os filtros que não são o status (tela, nota, motivo e busca) a uma consulta. */
function withFilters<T>(q: T, f: ReviewFilters): T {
  let out = q as unknown as Filterable;
  if (f.tela) out = out.eq("surface", f.tela);
  if (f.nota) out = out.eq("rating", f.nota === "boa" ? 1 : -1);
  if (f.motivo) out = out.eq("reason", f.motivo);
  if (f.origem) out = out.eq("origin", f.origem);
  const term = searchTerm(f.q);
  if (term) out = out.or(`question.ilike.%${term}%,answer.ilike.%${term}%,comment.ilike.%${term}%`);
  return out as unknown as T;
}

/**
 * Fila de revisão (equipe da plataforma; a RLS libera a leitura de todas as avaliações para ela),
 * contagem por status (com os demais filtros) e as métricas dos últimos 30 dias. Antes, apaga as
 * avaliações vencidas (retenção de 90 dias).
 */
export async function loadReview(filters: ReviewFilters): Promise<
  | { ok: true; items: FeedbackItem[]; count: number; stats: ReturnType<typeof summarize>; pending: number; gaps: number; counts: Record<StatusTab, number> }
  | { ok: false; reason: string }
> {
  const now = new Date().toISOString();
  await createAdminClient().from("ai_feedback").delete().lt("expires_at", now);

  const supabase = await createClient();
  const base = () => supabase.from("ai_feedback").select("id", { count: "exact", head: true }).gt("expires_at", now);
  let q = withFilters(
    supabase
      .from("ai_feedback")
      .select("id, surface, rating, reason, comment, question, answer, sources, status, origin, meta, review_note, created_at, workspace:workspaces(name)", { count: "exact" })
      .gt("expires_at", now)
      .order("created_at", { ascending: false }),
    filters,
  );
  if (filters.status !== "todas") q = q.eq("status", filters.status);
  const from = (filters.pagina - 1) * REVIEW_PAGE_SIZE;
  const { data, count, error } = await q.range(from, from + REVIEW_PAGE_SIZE - 1);
  if (error) return { ok: false, reason: /ai_feedback/i.test(error.message) || error.code === "42P01" ? MISSING : "Não foi possível carregar as avaliações." };

  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [{ data: statRows }, { count: gaps }, { count: pending }, ...statusCounts] = await Promise.all([
    // A % de boas conta só o que o usuário avaliou; as lacunas automáticas são contadas à parte.
    supabase.from("ai_feedback").select("surface, rating, reason").eq("origin", "usuario").gte("created_at", since).limit(10_000),
    supabase.from("ai_feedback").select("id", { count: "exact", head: true }).eq("origin", "automatico").gte("created_at", since),
    base().eq("status", "novo").eq("rating", -1),
    ...STATUSES.map((s) => withFilters(base().eq("status", s), filters)),
  ]);
  const counts = Object.fromEntries(STATUSES.map((s, i) => [s, statusCounts[i].count ?? 0])) as Record<StatusTab, number>;
  counts.todas = STATUSES.reduce((n, s) => n + counts[s], 0);

  const items = ((data ?? []) as unknown as Row[]).map(({ workspace, ...r }) => ({
    ...r,
    sources: Array.isArray(r.sources) ? r.sources : [],
    origin: (r.origin === "automatico" ? "automatico" : "usuario") as FeedbackItem["origin"],
    meta: r.meta && typeof r.meta === "object" ? r.meta : {},
    workspace: (Array.isArray(workspace) ? workspace[0]?.name : workspace?.name) ?? null,
  }));
  return { ok: true, items, count: count ?? 0, stats: summarize((statRows ?? []) as StatRow[]), pending: pending ?? 0, gaps: gaps ?? 0, counts };
}
