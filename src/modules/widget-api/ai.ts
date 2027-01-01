import "server-only";
import * as z from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { hitRateLimit, rateLimitMessage } from "@/lib/security/rate-limit";
import { friendlyAiError, generateWithLynn, lynnConfigError } from "@/modules/assistant/lynn";
import { markCitedSources } from "@/modules/assistant/citations";
import { NO_SOURCES_MESSAGE, SYSTEM_PROMPT, buildUserTurn } from "@/modules/assistant/prompt";
import { retrieveSources, type RetrievedSource } from "@/modules/assistant/retrieve";
import type { Source } from "@/modules/assistant/types";
import { redactSecrets } from "@/modules/diagnostics/redact";
import { LOG_CHAT_SYSTEM_PROMPT, buildLogChatTurn, normalizeHistory } from "@/modules/support/chat/prompt";
import { explainDatasetCode } from "@/modules/inspector/dataset-explain-server";
import { widgetJson, type WidgetContext } from "./auth";

/**
 * IA para o widget do Fluig: o mesmo Assistente (documentação oficial com fontes) e o mesmo chat do
 * log do Fluig Hubble, sem gravar conversas (o widget guarda o histórico na tela). Resposta em JSON único
 * (o Cadastro de Serviços do Fluig não repassa streaming).
 */
const History = z
  .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(8000) }))
  .max(12)
  .catch([]);

export const WidgetAssistantSchema = z.object({
  message: z.string().trim().min(2).max(4000),
  history: History,
});
export const WidgetLogChatSchema = z.object({
  message: z.string().trim().min(2).max(2000),
  history: History,
  context: z.string().min(1).max(32_000),
});

/** Explicação de dataset: o widget lê o código no Fluig (sessão do administrador) e envia. */
export const WidgetDatasetSchema = z.object({
  datasetId: z.string().trim().min(1).max(200).regex(/^[\w.$-]+$/),
  description: z.string().max(500).nullable().catch(null),
  code: z.string().min(1).max(150_000),
  offline: z.boolean().catch(false),
  mobileCache: z.boolean().catch(false),
});

export type WidgetSource = { index: number; title: string; url: string; cited: boolean };

const toWidgetSources = (list: Source[]): WidgetSource[] =>
  list.map((s) => ({ index: s.index, title: s.title, url: s.url, cited: Boolean(s.cited) }));
const publicSources = (list: RetrievedSource[]): Source[] =>
  list.map((s) => ({ index: s.index, title: s.title, url: s.url, kind: s.kind, entryId: s.entryId, snippet: s.snippet }));

/** Limite diário por token (o por minuto já foi aplicado na autenticação) e IA configurada. */
async function guard(ctx: WidgetContext): Promise<Response | null> {
  const notConfigured = lynnConfigError();
  if (notConfigured) return widgetJson({ error: `A IA do Fluig Hubble não está configurada. ${notConfigured}` }, 503);
  const day = await hitRateLimit("widgetAiDay", ctx.tokenId);
  if (!day.allowed) return widgetJson({ error: rateLimitMessage(day.retryAfterSeconds) }, 429);
  return null;
}

/** Histórico alternado começando por "user" (exigência do agente). */
function alternate(turns: { role: "user" | "assistant"; content: string }[]) {
  const out: { role: "user" | "assistant"; content: string }[] = [];
  for (const t of turns) {
    const last = out.at(-1);
    if (last && last.role === t.role) last.content = `${last.content}\n\n${t.content}`;
    else out.push({ ...t });
  }
  while (out.length > 0 && out[0].role !== "user") out.shift();
  return out;
}

/** Raio-X de datasets no widget: a mesma explicação da tela do Fluig Hubble (código sem segredos + artigos oficiais). */
export async function answerDatasetExplain(ctx: WidgetContext, input: z.infer<typeof WidgetDatasetSchema>): Promise<Response> {
  const blocked = await guard(ctx);
  if (blocked) return blocked;
  const res = await explainDatasetCode(createAdminClient(), {
    datasetId: input.datasetId,
    description: input.description,
    impl: input.code,
    offline: input.offline,
    mobileCache: input.mobileCache,
    label: "widget-raio-x",
  });
  if (!res.ok) return widgetJson({ error: res.error }, 502);
  // Fontes completas (o componente do Fluig Hubble usa os mesmos campos da tela web).
  return widgetJson({ text: res.text, sources: res.sources });
}

export async function answerAssistant(ctx: WidgetContext, input: z.infer<typeof WidgetAssistantSchema>, signal: AbortSignal): Promise<Response> {
  const blocked = await guard(ctx);
  if (blocked) return blocked;

  const question = redactSecrets(input.message).text;
  const history = input.history.map((h) => ({ role: h.role, content: redactSecrets(h.content).text }));
  const previous = [...history].reverse().find((h) => h.role === "user")?.content;

  let sources: RetrievedSource[];
  try {
    sources = await retrieveSources(createAdminClient(), question, previous);
  } catch {
    return widgetJson({ error: "Falha ao consultar a base de conhecimento do Fluig Hubble." }, 500);
  }
  // Sem fonte: não chama o modelo (evita resposta inventada).
  if (sources.length === 0) return widgetJson({ answer: NO_SOURCES_MESSAGE, sources: [] });

  try {
    const text = await generateWithLynn({
      system: SYSTEM_PROMPT,
      turns: alternate([...history, { role: "user", content: buildUserTurn(question, sources) }]),
      signal,
      label: "widget-assistente",
    });
    // Fontes completas (tipo e trecho, como na tela do Fluig Hubble); o painel antigo lê só título e URL.
    return widgetJson({ answer: text, sources: markCitedSources(text, publicSources(sources)) });
  } catch (error) {
    return widgetJson({ error: friendlyAiError(error) }, 502);
  }
}

export async function answerLogChat(ctx: WidgetContext, input: z.infer<typeof WidgetLogChatSchema>, signal: AbortSignal): Promise<Response> {
  const blocked = await guard(ctx);
  if (blocked) return blocked;

  // Segredos ocultados ANTES de qualquer uso do texto (o widget já manda só o resumo do log).
  const context = redactSecrets(input.context).text;
  const question = redactSecrets(input.message).text;
  const history = normalizeHistory(input.history.map((h) => ({ role: h.role, content: redactSecrets(h.content).text })));

  let sources: RetrievedSource[] = [];
  try {
    const previous = [...input.history].reverse().find((h) => h.role === "user")?.content;
    sources = await retrieveSources(createAdminClient(), question, previous);
  } catch {
    sources = [];
  }

  try {
    const text = await generateWithLynn({
      system: LOG_CHAT_SYSTEM_PROMPT,
      turns: [...history, { role: "user", content: buildLogChatTurn({ question, context, sources }) }],
      signal,
      label: "widget-log",
    });
    return widgetJson({ answer: text, sources: toWidgetSources(markCitedSources(text, publicSources(sources))) });
  } catch (error) {
    return widgetJson({ error: friendlyAiError(error) }, 502);
  }
}
