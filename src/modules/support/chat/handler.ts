import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { hitRateLimit } from "@/lib/security/rate-limit";
import { WRITE_ROLES, getActiveWorkspace } from "@/lib/workspace";
import { friendlyAiError, generateWithLynn, lynnConfigError } from "@/modules/assistant/lynn";
import { markCitedSources } from "@/modules/assistant/citations";
import { retrieveSources, type RetrievedSource } from "@/modules/assistant/retrieve";
import { detectedIssuesIn } from "@/modules/assistant/log-evidence";
import { withTicketLinks } from "@/modules/cases/case-links-server";
import type { Source } from "@/modules/assistant/types";
import { redactSecrets } from "@/modules/diagnostics/redact";
import { LOG_CHAT_SYSTEM_PROMPT, buildLogChatTurn, logRetrievalHint, normalizeHistory } from "./prompt";
import type { LogChatEvent, LogChatRequest } from "./schemas";

/**
 * Limite de uso por usuário, compartilhado entre as instâncias do servidor (só contadores: este
 * chat não grava perguntas nem respostas, porque o conteúdo do log é sensível).
 */
async function rateLimited(userId: string): Promise<string | null> {
  const minute = await hitRateLimit("logChatMinute", userId);
  if (!minute.allowed) return "Muitas perguntas em pouco tempo. Aguarde um minuto.";
  const day = await hitRateLimit("logChatDay", userId);
  if (!day.allowed) return "Limite diário de perguntas atingido.";
  return null;
}

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

/**
 * Responde perguntas sobre o log já analisado. O navegador manda o resumo da análise e alguns eventos
 * relacionados (nunca o arquivo inteiro); aqui os segredos são ocultados antes de chegar ao modelo e
 * a documentação oficial relevante é recuperada para fundamentar a resposta com citações.
 */
/**
 * Núcleo do assistente do log, sem sessão: oculta segredos, busca a documentação e gera a resposta,
 * emitindo os eventos (meta, delta, done ou error). Usado pela rota do Fluig Hubble (em streaming) e pela
 * rota do widget do Fluig (eventos juntos numa resposta só).
 */
/**
 * `userSession`: o cliente é o da sessão do usuário (tela do Fluig Hubble), então o link do ticket dos
 * casos resolvidos pode ser posto (a RLS decide). No widget do Fluig o cliente é o de serviço: sem link.
 */
export async function runLogChat(input: LogChatRequest, supabase: SupabaseClient, signal: AbortSignal, send: (event: LogChatEvent) => void, opts: { userSession?: boolean } = {}): Promise<void> {
  // Segredos ocultados ANTES de qualquer uso do texto.
  const context = redactSecrets(input.context).text;
  const question = redactSecrets(input.message).text;
  const history = normalizeHistory(input.history.map((h) => ({ role: h.role, content: redactSecrets(h.content).text })));

  // Documentação oficial relacionada (a base pode não estar instalada: segue sem fontes).
  let sources: RetrievedSource[] = [];
  try {
    const previous = [...input.history].reverse().find((h) => h.role === "user")?.content;
    const hint = logRetrievalHint(context);
    sources = await retrieveSources(supabase, hint ? `${question} ${hint}` : question, previous, { detectedIssues: detectedIssuesIn(context), caseText: context });
    if (opts.userSession) sources = await withTicketLinks(supabase, sources);
  } catch {
    sources = [];
  }
  const publicSources = (list: RetrievedSource[]): Source[] =>
    list.map((s) => ({ index: s.index, title: s.title, url: s.url, kind: s.kind, entryId: s.entryId, snippet: s.snippet }));

  try {
    send({ type: "meta", sources: publicSources(sources) });
    const text = await generateWithLynn({
      system: LOG_CHAT_SYSTEM_PROMPT,
      turns: [...history, { role: "user", content: buildLogChatTurn({ question, context, sources }) }],
      signal,
      label: "assistente-log",
    });
    send({ type: "delta", text });
    send({ type: "done", sources: markCitedSources(text, publicSources(sources)) });
  } catch (error) {
    if (!signal.aborted) {
      console.error("[assistente-log] falha ao gerar:", error instanceof Error ? error.message : error);
      send({ type: "error", message: friendlyAiError(error) });
    }
  }
}

export async function handleLogChat(input: LogChatRequest, requestSignal: AbortSignal): Promise<Response> {
  const workspace = await getActiveWorkspace();
  if (!workspace) return json({ error: "Sessão expirada. Entre novamente." }, 401);
  if (!(WRITE_ROLES as readonly string[]).includes(workspace.role)) {
    return json({ error: "Seu papel neste workspace não permite usar o assistente." }, 403);
  }
  const notConfigured = lynnConfigError();
  if (notConfigured) return json({ error: `O assistente não está configurado. ${notConfigured}` }, 503);
  const limited = await rateLimited(workspace.userId);
  if (limited) return json({ error: limited }, 429);

  const supabase = await createClient();
  const encoder = new TextEncoder();
  const abort = new AbortController();
  requestSignal.addEventListener("abort", () => abort.abort());

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: LogChatEvent) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      try {
        await runLogChat(input, supabase, abort.signal, send, { userSession: true });
      } finally {
        try {
          controller.close();
        } catch {
          // cliente desconectou
        }
      }
    },
    cancel() {
      abort.abort();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
