/**
 * Proxy do LYNN: gateway de modelos compatível com a API OpenAI Chat Completions.
 *
 * Fonte: documentação do LYNN, "Proxy" e "Chaves de Acesso":
 *   POST {https://proxy.lynn.totvs.ai}/chat/completions   Authorization: Bearer <chave de modelos>
 *   GET  /v2/model/info (modelos da tenant)
 * A chave de modelos (LYNN_PROXY_KEY) é outra, diferente da chave do agente: tem modelos liberados,
 * teto de gasto, cache e auto-trace (as chamadas aparecem no Monitor com tokens e custo).
 *
 * Uso: tarefas sem conversa, em que o prompt é do próprio Fluig Hubble (extração de casos). Sem
 * `server-only`: os scripts usam. O transporte é injetado (no app, pela proteção de SSRF).
 */
import * as z from "zod";
import type { LynnTransport } from "./lynn-core";

export const DEFAULT_PROXY_URL = "https://proxy.lynn.totvs.ai";

export type ProxyConfig = { baseUrl: URL; apiKey: string };

type Env = Record<string, string | undefined>;

export function readProxyConfig(env: Env = process.env): { ok: true; config: ProxyConfig } | { ok: false; error: string } {
  const apiKey = env.LYNN_PROXY_KEY?.trim();
  if (!apiKey) return { ok: false, error: "Falta LYNN_PROXY_KEY (chave de modelos do Proxy do LYNN)." };
  let baseUrl: URL;
  try {
    baseUrl = new URL(env.LYNN_PROXY_URL?.trim() || DEFAULT_PROXY_URL);
  } catch {
    return { ok: false, error: "LYNN_PROXY_URL inválida." };
  }
  if (baseUrl.protocol !== "https:" || baseUrl.username || baseUrl.password) return { ok: false, error: "LYNN_PROXY_URL precisa ser https, sem credenciais." };
  return { ok: true, config: { baseUrl, apiKey } };
}

export type ProxyMessage = { role: "system" | "user" | "assistant"; content: string };
export type ProxyUsage = { promptTokens: number; completionTokens: number };
export type ProxyResult = { text: string; usage: ProxyUsage; model: string };

const ResponseSchema = z.object({
  model: z.string().catch(""),
  choices: z.array(z.object({ message: z.object({ content: z.string().nullable().catch(null) }) })).min(1),
  usage: z.object({ prompt_tokens: z.number().catch(0), completion_tokens: z.number().catch(0) }).partial().nullish().catch(null),
});

/**
 * Erro do Proxy com o que a documentação pede para investigar: status HTTP, o `code` de 8 dígitos
 * do LYNN (quando vier) e a mensagem. Nunca inclui a chave.
 */
export class ProxyError extends Error {
  constructor(
    public status: number | null,
    public code: string | null,
    message: string,
    public retryable: boolean,
  ) {
    super(message);
    this.name = "ProxyError";
  }
}

/** Lê o corpo de erro (formato do LYNN ou do OpenAI) sem confiar nele. */
export function proxyErrorOf(status: number, body: string): ProxyError {
  let code: string | null = null;
  let message = "";
  try {
    const j = JSON.parse(body) as { code?: unknown; message?: unknown; error?: { message?: unknown; code?: unknown } | string };
    code = typeof j.code === "string" && /^\d{8}$/.test(j.code) ? j.code : null;
    const inner = typeof j.error === "object" && j.error ? j.error : null;
    message = String(j.message ?? inner?.message ?? (typeof j.error === "string" ? j.error : "") ?? "");
  } catch {
    message = body;
  }
  const budget = /budget|gasto|limit.*exceed|excedeu/i.test(message);
  const retryable = !budget && (status === 429 || status >= 500);
  return new ProxyError(status, code, `Proxy do LYNN respondeu HTTP ${status}${code ? ` (code ${code})` : ""}: ${message.replace(/\s+/g, " ").slice(0, 200)}`, retryable);
}

/** Uma chamada de chat completions. Com `json`, pede objeto JSON (response_format). */
export async function proxyChat(
  config: ProxyConfig,
  transport: LynnTransport,
  input: { model: string; messages: ProxyMessage[]; temperature?: number; maxTokens?: number; json?: boolean; timeoutMs?: number; signal?: AbortSignal; metadata?: Record<string, string> },
): Promise<ProxyResult> {
  const body = {
    model: input.model,
    messages: input.messages,
    temperature: input.temperature ?? 0,
    max_tokens: input.maxTokens ?? 2000,
    ...(input.json ? { response_format: { type: "json_object" } } : {}),
    ...(input.metadata ? { metadata: input.metadata } : {}),
  };
  const url = new URL("/chat/completions", config.baseUrl);
  let res: Awaited<ReturnType<LynnTransport>>;
  try {
    res = await transport({
      url,
      headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
      timeoutMs: input.timeoutMs ?? 90_000,
      signal: input.signal,
    });
  } catch (e) {
    throw new ProxyError(null, null, `Falha de rede ao chamar o Proxy do LYNN: ${(e as Error).message.slice(0, 120)}`, true);
  }
  if (res.status < 200 || res.status >= 300) throw proxyErrorOf(res.status, res.body);
  let raw: unknown;
  try {
    raw = JSON.parse(res.body);
  } catch {
    throw new ProxyError(res.status, null, "Resposta do Proxy não é JSON.", false);
  }
  const parsed = ResponseSchema.safeParse(raw);
  if (!parsed.success) throw new ProxyError(res.status, null, "Resposta do Proxy fora do formato esperado.", false);
  const text = parsed.data.choices[0].message.content ?? "";
  if (!text.trim()) throw new ProxyError(res.status, null, "O modelo respondeu sem conteúdo.", true);
  return {
    text,
    model: parsed.data.model || input.model,
    usage: { promptTokens: parsed.data.usage?.prompt_tokens ?? 0, completionTokens: parsed.data.usage?.completion_tokens ?? 0 },
  };
}
