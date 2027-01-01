import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { hitRateLimit, rateLimitMessage } from "@/lib/security/rate-limit";
import { lynnConfigError } from "@/modules/assistant/lynn";
import { runLogChat } from "@/modules/support/chat/handler";
import type { LogChatEvent, LogChatRequest } from "@/modules/support/chat/schemas";
import { loadLogCitations } from "@/modules/support/log-citations-server";
import { findSolutions } from "@/modules/support/solutions";
import type { SolutionsRequest } from "@/modules/support/schemas";
import { widgetJson, type WidgetContext } from "./auth";

/**
 * Análise de logs no widget do Fluig: os mesmos serviços da tela de Análises do Fluig Hubble (assistente
 * do log, soluções oficiais e citações do log na documentação), sem sessão (quem chama é o servidor
 * do Fluig com o token do widget). O Cadastro de Serviços não repassa streaming: o chat devolve os
 * mesmos eventos da rota do Fluig Hubble, juntos, e o widget os reproduz.
 */
export async function widgetSupportChat(ctx: WidgetContext, input: LogChatRequest, signal: AbortSignal): Promise<Response> {
  const notConfigured = lynnConfigError();
  if (notConfigured) return widgetJson({ error: `A IA do Fluig Hubble não está configurada. ${notConfigured}` }, 503);
  const day = await hitRateLimit("widgetAiDay", ctx.tokenId);
  if (!day.allowed) return widgetJson({ error: rateLimitMessage(day.retryAfterSeconds) }, 429);
  const events: LogChatEvent[] = [];
  await runLogChat(input, createAdminClient(), signal, (e) => events.push(e));
  return widgetJson({ events });
}

export async function widgetSolutions(input: SolutionsRequest): Promise<Response> {
  const { issueIds, hasSlow, queries } = input;
  if (issueIds.length === 0 && !hasSlow && queries.length === 0) return widgetJson({ solutions: [] });
  try {
    return widgetJson({ solutions: await findSolutions(issueIds, hasSlow, queries, createAdminClient()) });
  } catch {
    // Falha na base não quebra a análise (mesmo critério da rota do Fluig Hubble).
    return widgetJson({ solutions: [] });
  }
}

export async function widgetLogCitations(): Promise<Response> {
  try {
    return widgetJson({ citations: await loadLogCitations() });
  } catch {
    return widgetJson({ citations: [] });
  }
}
