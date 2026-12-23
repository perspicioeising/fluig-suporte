/**
 * fetch dos componentes do Hubble dentro do widget (injetado pelo esbuild no lugar do fetch global,
 * só no pacote do widget). As rotas /api/* do Hubble não existem no Fluig: estas vão pelo dsHubble
 * (servidor do Fluig → Cadastro de Serviços → /api/widget/v1/*) e voltam no mesmo formato da rota do
 * Hubble. Qualquer outro endereço (APIs do próprio Fluig) segue para o fetch do navegador.
 */
import { callHubble } from "./fluig";

/** Rota do Hubble → ação do dsHubble. `stream`: a rota do Hubble responde NDJSON (eventos). */
const ROUTES: Record<string, { acao: string; stream?: boolean }> = {
  "/api/support/chat": { acao: "chat-log", stream: true },
  "/api/support/solutions": { acao: "solucoes" },
  "/api/support/log-citations": { acao: "citacoes" },
};

const urlOf = (input: RequestInfo | URL) => (typeof input === "string" ? input : input instanceof URL ? input.href : input.url);

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

export async function hubbleFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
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
  if (route.stream) {
    const lines = (res.data.events ?? []).map((e) => JSON.stringify(e)).join("\n");
    return new Response(`${lines}\n`, { status: 200, headers: { "Content-Type": "application/x-ndjson; charset=utf-8" } });
  }
  const { ok: _ok, ...body } = res.data as Record<string, unknown>;
  void _ok;
  return jsonResponse(body);
}

export { hubbleFetch as fetch };
