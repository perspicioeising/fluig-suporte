import "server-only";
import { createClient } from "@/lib/supabase/server";
import { WRITE_ROLES, getActiveWorkspace } from "@/lib/workspace";
import { CHAT_MODEL, getAnthropicClient } from "@/modules/assistant/anthropic";
import { markCitedSources } from "@/modules/assistant/citations";
import { retrieveSources, type RetrievedSource } from "@/modules/assistant/retrieve";
import type { Source } from "@/modules/assistant/types";
import { friendlyAnthropicError } from "@/modules/diagnostics/analyze";
import { redactSecrets } from "@/modules/diagnostics/redact";
import { LOG_CHAT_SYSTEM_PROMPT, buildLogChatTurn, normalizeHistory } from "./prompt";
import type { LogChatEvent, LogChatRequest } from "./schemas";

const MAX_PER_MINUTE = 12;
const MAX_PER_DAY = 200;
const MAX_OUTPUT_TOKENS = 2048;

/**
 * Limite de uso por usuário, em memória do servidor. Não persiste nada de propósito: o conteúdo do
 * log é sensível e este chat não grava perguntas nem respostas.
 */
const usage = new Map<string, number[]>();

function rateLimited(userId: string): string | null {
  const now = Date.now();
  const hits = (usage.get(userId) ?? []).filter((t) => now - t < 86_400_000);
  if (hits.filter((t) => now - t < 60_000).length >= MAX_PER_MINUTE) return "Muitas perguntas em pouco tempo. Aguarde um minuto.";
  if (hits.length >= MAX_PER_DAY) return "Limite diário de perguntas atingido.";
  hits.push(now);
  usage.set(userId, hits);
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
export async function handleLogChat(input: LogChatRequest, requestSignal: AbortSignal): Promise<Response> {
  const workspace = await getActiveWorkspace();
  if (!workspace) return json({ error: "Sessão expirada. Entre novamente." }, 401);
  if (!(WRITE_ROLES as readonly string[]).includes(workspace.role)) {
    return json({ error: "Seu papel neste workspace não permite usar o assistente." }, 403);
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    return json({ error: "O assistente não está configurado (ANTHROPIC_API_KEY ausente no servidor)." }, 503);
  }
  const limited = rateLimited(workspace.userId);
  if (limited) return json({ error: limited }, 429);

  // Segredos ocultados ANTES de qualquer uso do texto.
  const context = redactSecrets(input.context).text;
  const question = redactSecrets(input.message).text;
  const history = normalizeHistory(input.history.map((h) => ({ role: h.role, content: redactSecrets(h.content).text })));

  // Documentação oficial relacionada (a base pode não estar instalada: segue sem fontes).
  const supabase = await createClient();
  let sources: RetrievedSource[] = [];
  try {
    const previous = [...input.history].reverse().find((h) => h.role === "user")?.content;
    sources = await retrieveSources(supabase, question, previous);
  } catch {
    sources = [];
  }
  const publicSources = (list: RetrievedSource[]): Source[] =>
    list.map((s) => ({ index: s.index, title: s.title, url: s.url, kind: s.kind, entryId: s.entryId, snippet: s.snippet }));

  const encoder = new TextEncoder();
  const abort = new AbortController();
  requestSignal.addEventListener("abort", () => abort.abort());

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: LogChatEvent) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      try {
        send({ type: "meta", sources: publicSources(sources) });

        const modelStream = getAnthropicClient().messages.stream(
          {
            model: CHAT_MODEL,
            max_tokens: MAX_OUTPUT_TOKENS,
            system: LOG_CHAT_SYSTEM_PROMPT,
            messages: [...history, { role: "user", content: buildLogChatTurn({ question, context, sources }) }],
          },
          { signal: abort.signal },
        );

        let text = "";
        for await (const event of modelStream) {
          if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
            text += event.delta.text;
            send({ type: "delta", text: event.delta.text });
          }
        }
        const final = await modelStream.finalMessage();
        if (final.stop_reason === "max_tokens") {
          const note = "\n\n_(Resposta interrompida pelo limite de tamanho. Peça para continuar ou faça uma pergunta mais específica.)_";
          text += note;
          send({ type: "delta", text: note });
        }
        send({ type: "done", sources: markCitedSources(text, publicSources(sources)) });
      } catch (error) {
        if (!abort.signal.aborted) {
          console.error("[assistente-log] falha ao gerar:", error instanceof Error ? error.message : error);
          send({ type: "error", message: friendlyAnthropicError(error) });
        }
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
