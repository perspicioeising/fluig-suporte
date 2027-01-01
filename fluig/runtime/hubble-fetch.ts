/**
 * fetch dos componentes do Fluig Hubble dentro do widget (injetado pelo esbuild no lugar do fetch global,
 * só no pacote do widget). As rotas /api/* do Fluig Hubble não existem no Fluig: estas vão pelo dsHubble
 * (servidor do Fluig → Cadastro de Serviços → /api/widget/v1/*) e voltam no mesmo formato da rota do
 * Fluig Hubble. Qualquer outro endereço (APIs do próprio Fluig) segue para o fetch do navegador.
 */
import type { Source } from "@/modules/assistant/types";
import { historyOf, newId, recordExchange } from "./assistant-store";
import { callHubble } from "./fluig";

/** Rota do Fluig Hubble → ação do dsHubble. `stream`: a rota do Fluig Hubble responde NDJSON (eventos). */
const ROUTES: Record<string, { acao: string; stream?: boolean }> = {
  "/api/support/chat": { acao: "chat-log", stream: true },
  "/api/support/solutions": { acao: "solucoes" },
  "/api/support/log-citations": { acao: "citacoes" },
};

const urlOf = (input: RequestInfo | URL) => (typeof input === "string" ? input : input instanceof URL ? input.href : input.url);

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const ndjson = (events: unknown[]) =>
  new Response(`${events.map((e) => JSON.stringify(e)).join("\n")}\n`, { status: 200, headers: { "Content-Type": "application/x-ndjson; charset=utf-8" } });

/**
 * Assistente IA: no Fluig Hubble a rota guarda a conversa no banco; aqui o histórico fica neste navegador
 * e vai junto com a pergunta (ação "assistente"). Devolve os mesmos eventos da rota do Fluig Hubble.
 */
async function assistantChat(init?: RequestInit): Promise<Response> {
  let body: { conversationId?: string; message?: string };
  try {
    body = JSON.parse(typeof init?.body === "string" ? init.body : "{}");
  } catch {
    return jsonResponse({ error: "JSON inválido." }, 400);
  }
  const message = (body.message ?? "").trim();
  if (message.length < 2) return jsonResponse({ error: "Escreva a pergunta." }, 400);
  const known = body.conversationId ?? null;
  const conversationId = known ?? newId();
  const res = await callHubble<{ answer: string; sources?: Source[] }>("assistente", { message, history: historyOf(known) });
  if (init?.signal?.aborted) throw new DOMException("Cancelado.", "AbortError");
  if (!res.ok) return jsonResponse({ error: res.error }, 502);
  const sources = res.data.sources ?? [];
  const { messageId } = recordExchange(conversationId, message, res.data.answer, sources);
  return ndjson([
    { type: "meta", conversationId, sources },
    { type: "delta", text: res.data.answer },
    { type: "done", messageId, sources },
  ]);
}

export async function hubbleFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (urlOf(input).split("?")[0] === "/api/assistant/chat") return assistantChat(init);
  const route = ROUTES[urlOf(input).split("?")[0]];
  if (!route) return globalThis.fetch(input, init);
  if (init?.signal?.aborted) throw new DOMException("Cancelado.", "AbortError");
  let payload: unknown = {};
  try {
    payload = typeof init?.body === "string" && init.body ? JSON.parse(init.body) : {};
  } catch {
    return jsonResponse({ error: "JSON inválido." }, 400);
  }
  const res = await callHubble<{ events?: unknown[] } & Record<string, unknown>>(route.acao, payload);
  if (init?.signal?.aborted) throw new DOMException("Cancelado.", "AbortError");
  if (!res.ok) return jsonResponse({ error: res.error }, 502);
  if (route.stream) return ndjson(res.data.events ?? []);
  const { ok: _ok, ...body } = res.data as Record<string, unknown>;
  void _ok;
  return jsonResponse(body);
}

export { hubbleFetch as fetch };
