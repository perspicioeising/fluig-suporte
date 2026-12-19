import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { FeedbackStatus, Reason, ReviewFilters, Surface } from "./schemas";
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
  review_note: string | null;
  created_at: string;
  workspace: string | null;
};

type Row = Omit<FeedbackItem, "workspace"> & { workspace?: { name: string } | { name: string }[] | null };

const MISSING = "A avaliação ainda não está ativa: aplique a migration 20261219000023_ai_feedback.sql.";

/**
 * Fila de revisão (equipe da plataforma; a RLS libera a leitura de todas as avaliações para ela) e
 * as métricas dos últimos 30 dias. Antes, apaga as avaliações vencidas (retenção de 90 dias).
 */
export async function loadReview(filters: ReviewFilters): Promise<
  | { ok: true; items: FeedbackItem[]; count: number; stats: ReturnType<typeof summarize>; pending: number }
  | { ok: false; reason: string }
> {
  const now = new Date().toISOString();
  await createAdminClient().from("ai_feedback").delete().lt("expires_at", now);

  const supabase = await createClient();
  let q = supabase
    .from("ai_feedback")
    .select("id, surface, rating, reason, comment, question, answer, sources, status, review_note, created_at, workspace:workspaces(name)", { count: "exact" })
    .gt("expires_at", now)
    .order("created_at", { ascending: false });
  if (filters.tela) q = q.eq("surface", filters.tela);
  if (filters.nota) q = q.eq("rating", filters.nota === "boa" ? 1 : -1);
  if (filters.status) q = q.eq("status", filters.status);
  if (filters.motivo) q = q.eq("reason", filters.motivo);
  const from = (filters.pagina - 1) * REVIEW_PAGE_SIZE;
  const { data, count, error } = await q.range(from, from + REVIEW_PAGE_SIZE - 1);
  if (error) return { ok: false, reason: /ai_feedback/i.test(error.message) || error.code === "42P01" ? MISSING : "Não foi possível carregar as avaliações." };

  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [{ data: statRows }, { count: pending }] = await Promise.all([
    supabase.from("ai_feedback").select("surface, rating, reason").gte("created_at", since).limit(10_000),
    supabase.from("ai_feedback").select("id", { count: "exact", head: true }).eq("status", "novo").eq("rating", -1).gt("expires_at", now),
  ]);

  const items = ((data ?? []) as unknown as Row[]).map(({ workspace, ...r }) => ({
    ...r,
    sources: Array.isArray(r.sources) ? r.sources : [],
    workspace: (Array.isArray(workspace) ? workspace[0]?.name : workspace?.name) ?? null,
  }));
  return { ok: true, items, count: count ?? 0, stats: summarize((statRows ?? []) as StatRow[]), pending: pending ?? 0 };
}
