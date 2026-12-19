"use server";

import * as z from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getActiveWorkspace } from "@/lib/workspace";
import { getPlatformRole } from "@/lib/platform";
import { audit } from "@/lib/security/audit";
import { anonymize } from "./anonymize";
import { FeedbackInputSchema, STATUSES, SURFACES, type FeedbackInput } from "./schemas";
import { testCasesCsv } from "./stats";
import { configVersion } from "./config-version";

export type FeedbackResult = { ok: true } | { ok: false; error: string };

const MISSING = "A avaliação ainda não está ativa: aplique a migration 20261219000023_ai_feedback.sql.";
const isMissingTable = (e: { code?: string; message?: string } | null) => !!e && (e.code === "42P01" || e.code === "PGRST205" || /ai_feedback/i.test(e.message ?? ""));
const cut = (s: string | null | undefined, max: number) => (s ? anonymize(s).slice(0, max) : null);

/**
 * Grava (ou troca) a avaliação do usuário para uma resposta. O conteúdo é anonimizado aqui, no
 * servidor, antes de ir para o banco: a revisão é feita por quem não deve ver dado de cliente.
 */
export async function submitFeedback(input: FeedbackInput): Promise<FeedbackResult> {
  const parsed = FeedbackInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Avaliação inválida." };
  const workspace = await getActiveWorkspace();
  if (!workspace) return { ok: false, error: "Sessão expirada. Entre novamente." };
  const f = parsed.data;
  const content = {
    rating: f.rating,
    // Motivo e comentário só fazem sentido na avaliação ruim.
    reason: f.rating === -1 ? (f.reason ?? null) : null,
    comment: cut(f.comment?.trim() || null, 1000),
    question: cut(f.question, 4000),
    answer: cut(f.answer, 12_000),
    sources: f.sources.map((s) => ({ title: s.title.slice(0, 300), url: s.url.slice(0, 1000) })),
    // Quem avaliou foi o usuário (mesmo que a resposta já estivesse na fila como lacuna automática).
    origin: "usuario" as const,
    meta: configVersion(f.surface),
  };
  const supabase = await createClient();
  const { data: existing, error: findError } = await supabase
    .from("ai_feedback")
    .select("id")
    .eq("user_id", workspace.userId)
    .eq("surface", f.surface)
    .eq("message_key", f.messageKey)
    .maybeSingle();
  if (findError) return { ok: false, error: isMissingTable(findError) ? MISSING : "Não foi possível registrar a avaliação." };

  const { error } = existing
    ? await supabase
        .from("ai_feedback")
        .update({ ...content, updated_at: new Date().toISOString(), expires_at: new Date(Date.now() + 90 * 86_400_000).toISOString() })
        .eq("id", existing.id)
    : await supabase.from("ai_feedback").insert({ ...content, workspace_id: workspace.workspaceId, surface: f.surface, message_key: f.messageKey });
  if (error) return { ok: false, error: isMissingTable(error) ? MISSING : "Não foi possível registrar a avaliação." };
  return { ok: true };
}

/** Retira a avaliação (clicar de novo no mesmo botão). */
export async function removeFeedback(surface: string, messageKey: string): Promise<FeedbackResult> {
  const parsed = z.object({ surface: z.enum(SURFACES), key: z.string().trim().min(1).max(100) }).safeParse({ surface, key: messageKey });
  if (!parsed.success) return { ok: false, error: "Avaliação inválida." };
  const workspace = await getActiveWorkspace();
  if (!workspace) return { ok: false, error: "Sessão expirada. Entre novamente." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("ai_feedback")
    .delete()
    .eq("user_id", workspace.userId)
    .eq("surface", parsed.data.surface)
    .eq("message_key", parsed.data.key);
  if (error) return { ok: false, error: isMissingTable(error) ? MISSING : "Não foi possível retirar a avaliação." };
  return { ok: true };
}

/**
 * Revisão de uma avaliação (equipe da plataforma): status e anotação. O papel é conferido aqui; só
 * então a gravação usa o service role, porque os campos de revisão não têm grant para o usuário.
 */
export async function reviewFeedback(id: string, status: string, note: string | null): Promise<FeedbackResult> {
  const parsed = z
    .object({ id: z.uuid(), status: z.enum(STATUSES), note: z.string().trim().max(2000).nullable() })
    .safeParse({ id, status, note: note?.trim() || null });
  if (!parsed.success) return { ok: false, error: "Revisão inválida." };
  if (!(await getPlatformRole())) return { ok: false, error: "Só a equipe da plataforma revisa avaliações." };
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const admin = createAdminClient();
  // Caso de teste não expira (é a referência das próximas rodadas); os demais voltam aos 90 dias.
  const expires = new Date(Date.now() + (parsed.data.status === "virou_teste" ? 3650 : 90) * 86_400_000).toISOString();
  const { data, error } = await admin
    .from("ai_feedback")
    .update({ status: parsed.data.status, review_note: parsed.data.note, reviewed_by: auth.user?.id ?? null, reviewed_at: new Date().toISOString(), expires_at: expires })
    .eq("id", parsed.data.id)
    .select("workspace_id")
    .maybeSingle();
  if (error || !data) return { ok: false, error: "Não foi possível salvar a revisão." };
  await audit({
    workspaceId: data.workspace_id as string,
    userId: auth.user?.id ?? null,
    action: "feedback.review",
    detail: { id: parsed.data.id, status: parsed.data.status },
  });
  revalidatePath("/interno/avaliacoes");
  return { ok: true };
}

/** CSV com as avaliações marcadas como "virou caso de teste", para levar à planilha de homologação. */
export async function exportTestCases(): Promise<{ ok: true; csv: string } | { ok: false; error: string }> {
  if (!(await getPlatformRole())) return { ok: false, error: "Só a equipe da plataforma exporta os casos de teste." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ai_feedback")
    .select("question, review_note, sources, answer")
    .eq("status", "virou_teste")
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: true })
    .limit(2000);
  if (error) return { ok: false, error: "Não foi possível exportar." };
  return { ok: true, csv: testCasesCsv((data ?? []) as Parameters<typeof testCasesCsv>[0]) };
}
