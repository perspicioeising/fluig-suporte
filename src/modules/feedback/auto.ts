import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { anonymize } from "./anonymize";
import { configVersion } from "./config-version";
import type { Surface } from "./schemas";

/**
 * Registra uma lacuna na fila de revisão sem esperar o 👎: o assistente respondeu que a documentação
 * importada não tem a informação. Grava com a sessão do próprio usuário (RLS) e nunca derruba a
 * resposta: qualquer erro (ex.: migration não aplicada) é ignorado.
 */
export async function recordGap(
  supabase: SupabaseClient,
  input: { workspaceId: string; surface: Surface; messageKey: string; question: string; answer: string; sources: { title: string; url: string }[] },
): Promise<void> {
  try {
    await supabase.from("ai_feedback").insert({
      workspace_id: input.workspaceId,
      surface: input.surface,
      message_key: input.messageKey.slice(0, 100),
      rating: -1,
      reason: "nao_respondeu",
      origin: "automatico",
      question: anonymize(input.question).slice(0, 4000),
      answer: anonymize(input.answer).slice(0, 12_000),
      sources: input.sources.slice(0, 30).map((s) => ({ title: s.title.slice(0, 300), url: s.url.slice(0, 1000) })),
      meta: configVersion(input.surface),
    });
  } catch {
    // Sem a tabela/migration ou sem permissão: a resposta segue normalmente.
  }
}
