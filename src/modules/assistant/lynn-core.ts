/**
 * Cliente do LYNN (foundation de IA da TOTVS): execução de um agente próprio da tenant pela Agents API.
 *
 * Fonte: TDN, "API do LYNN Builder" (espaço LABS):
 *   POST {base}/api/agents/projects/{project_id}/agents/{agent_id}/run
 *   Cabeçalhos: x-dta-api-key, x-dta-project, Content-Type: application/json (opcional x-dta-trace-id)
 *   Corpo: { content, data: {}, dta_extras: {} }
 *   Resposta: { content: "Resposta do agente", data: { trace_id, session_id, ... }, dta_extras: {} }
 *
 * Sem `server-only` de propósito: o script de ingestão (tradução do catálogo) também usa. O transporte
 * HTTP é injetado: no app passa pela proteção de SSRF (lynn.ts); no script, pelo fetch do Node.
 * A chave só existe no servidor (LYNN_API_KEY) e nunca é registrada em log.
 */
import * as z from "zod";

export const DEFAULT_LYNN_BASE_URL = "https://totvs.studio.lynn.totvs.ai";

export type LynnConfig = { baseUrl: URL; project: string; agentId: string; apiKey: string };

/** Ids de projeto e agente vão no caminho da URL: só caracteres seguros. */
export const ID_RE = /^[\w.-]{1,128}$/;

export type LynnConfigResult = { ok: true; config: LynnConfig } | { ok: false; error: string };

type Env = Record<string, string | undefined>;

/** Lê e valida a configuração do LYNN das variáveis de ambiente. */
export function readLynnConfig(env: Env = process.env): LynnConfigResult {
  const apiKey = env.LYNN_API_KEY?.trim();
  const project = env.LYNN_PROJECT?.trim();
  const agentId = env.LYNN_AGENT_ID?.trim();
  const missing = [!apiKey && "LYNN_API_KEY", !project && "LYNN_PROJECT", !agentId && "LYNN_AGENT_ID"].filter(Boolean);
  if (missing.length > 0) return { ok: false, error: `IA não configurada no servidor: faltam ${missing.join(", ")}.` };
  if (!ID_RE.test(project!) || !ID_RE.test(agentId!)) {
    return { ok: false, error: "LYNN_PROJECT ou LYNN_AGENT_ID com caracteres inválidos." };
  }
  let baseUrl: URL;
  try {
    baseUrl = new URL(env.LYNN_BASE_URL?.trim() || DEFAULT_LYNN_BASE_URL);
  } catch {
    return { ok: false, error: "LYNN_BASE_URL inválida." };
  }
  if (baseUrl.protocol !== "https:" || baseUrl.username || baseUrl.password || (baseUrl.pathname !== "/" && baseUrl.pathname !== "")) {
    return { ok: false, error: "LYNN_BASE_URL precisa ser só o endereço https da organização (ex.: https://minhaorg.studio.lynn.totvs.ai)." };
  }
  return { ok: true, config: { baseUrl, project: project!, agentId: agentId!, apiKey: apiKey! } };
}

export function isLynnConfigured(env: Env = process.env): boolean {
  return readLynnConfig(env).ok;
}

export function runUrl(config: LynnConfig): URL {
  const path = `/api/agents/projects/${encodeURIComponent(config.project)}/agents/${encodeURIComponent(config.agentId)}/run`;
  return new URL(path, config.baseUrl);
}

export type Turn = { role: "user" | "assistant"; content: string };

/**
 * O agente recebe um texto só (`content`). As instruções do app, o histórico e a mensagem atual vão
 * em blocos marcados, para o agente (um LLM Chat no LYNN Builder) seguir as regras do Fluig Hubble sem
 * depender de memória de sessão do lado do LYNN.
 */
export function buildLynnContent(input: { system: string; turns: Turn[] }): string {
  const turns = input.turns.filter((t) => t.content.trim());
  const last = turns.at(-1);
  const history = last?.role === "user" ? turns.slice(0, -1) : turns;
  const parts = [`<instrucoes>\n${input.system.trim()}\n</instrucoes>`];
  if (history.length > 0) {
    const lines = history.map((t) => `${t.role === "user" ? "Usuário" : "Assistente"}: ${t.content.trim()}`);
    parts.push(`<historico>\n${lines.join("\n\n")}\n</historico>`);
  }
  if (last?.role === "user") parts.push(`<mensagem>\n${last.content.trim()}\n</mensagem>`);
  parts.push("Responda à <mensagem> seguindo as <instrucoes>. Responda só com o texto final, em Markdown.");
  return parts.join("\n\n");
}

const RunResponseSchema = z.object({
  content: z.unknown(),
  data: z
    .object({ trace_id: z.string().optional().catch(undefined), session_id: z.string().optional().catch(undefined) })
    .partial()
    .nullish()
    .catch(null),
});

export type LynnRunResult = { text: string; traceId: string | null };

/** Aviso do LYNN quando a resposta passa do limite de tokens do nó LLM Chat. */
const TOKEN_LIMIT_RE = /excedeu o limite de tokens|max_tokens\s*=/i;

export type LynnErrorKind =
  | "auth"
  | "forbidden"
  | "not-found"
  | "rejected"
  | "rate-limit"
  | "unavailable"
  | "timeout"
  | "network"
  | "empty"
  | "format"
  | "token-limit";

export class LynnError extends Error {
  constructor(
    public kind: LynnErrorKind,
    public status: number | null,
    message: string,
  ) {
    super(message);
    this.name = "LynnError";
  }
}

export function errorForStatus(status: number, headers?: Record<string, string>, body?: string): LynnError {
  if (status === 401) return new LynnError("auth", status, `LYNN respondeu HTTP ${status}`);
  if (status === 403) return new LynnError("forbidden", status, `LYNN respondeu HTTP ${status}`);
  if (status === 404) return new LynnError("not-found", status, `LYNN respondeu HTTP ${status}`);
  if (status === 429) {
    // Budget esgotado: o LYNN devolve 429 com "Budget has been exceeded" no corpo.
    if (body && /budget has been exceeded/i.test(body)) {
      return new LynnError("rate-limit", status, "LYNN budget exceeded");
    }
    const retryAfter = headers?.["retry-after"] ?? headers?.["x-ratelimit-reset-after"];
    const secs = retryAfter ? parseInt(retryAfter, 10) : null;
    const retryPart = secs && Number.isFinite(secs) && secs > 0 ? ` retry=${secs}` : "";
    return new LynnError("rate-limit", status, `LYNN respondeu HTTP ${status}${retryPart}`);
  }
  if (status >= 500) return new LynnError("unavailable", status, `LYNN respondeu HTTP ${status}`);
  return new LynnError("rejected", status, `LYNN respondeu HTTP ${status}`);
}

/** Extrai o texto da resposta do agente. `content` costuma ser texto; outro formato vira JSON legível. */
export function parseRunResponse(bodyText: string): LynnRunResult {
  let raw: unknown;
  try {
    raw = JSON.parse(bodyText);
  } catch {
    throw new LynnError("format", 200, "Resposta do LYNN não é JSON.");
  }
  const parsed = RunResponseSchema.safeParse(raw);
  if (!parsed.success) throw new LynnError("format", 200, "Resposta do LYNN fora do formato esperado.");
  const { content, data } = parsed.data;
  const text =
    typeof content === "string" ? content : content === null || content === undefined ? "" : JSON.stringify(content, null, 2);
  if (!text.trim()) throw new LynnError("empty", 200, "O agente respondeu sem conteúdo.");
  // O LYNN devolve o aviso de limite como se fosse a resposta (HTTP 200): vira erro, para não ser
  // exibido nem salvo como diagnóstico.
  if (TOKEN_LIMIT_RE.test(text) && text.length < 600) throw new LynnError("token-limit", 200, "Limite de tokens do nó do agente.");
  return { text, traceId: data?.trace_id ?? null };
}

/** Mensagem para o usuário, sem detalhes internos nem a chave. */
export function friendlyAiError(error: unknown): string {
  if (error instanceof LynnError) {
    switch (error.kind) {
      case "auth":
        return "A chave do LYNN configurada no servidor foi recusada. Confira LYNN_API_KEY.";
      case "forbidden":
        return "A chave do LYNN não pode executar este agente. Ela precisa do escopo agent:run e, se tiver agentes selecionados, incluir o agente do Fluig Hubble.";
      case "not-found":
        return "Projeto ou agente não encontrado no LYNN. Confira LYNN_PROJECT e LYNN_AGENT_ID (precisa ser um agente próprio da tenant; agentes instalados não funcionam por chave).";
      case "rate-limit": {
        if (/budget exceeded/i.test(error.message)) {
          return "O budget do LYNN para este projeto foi esgotado. Um administrador precisa aumentar o limite de créditos no painel do LYNN (totvs.studio.lynn.totvs.ai).";
        }
        const m = /retry=(\d+)/.exec(error.message);
        const secs = m ? parseInt(m[1], 10) : null;
        const wait = secs && secs > 5 ? ` Aguarde ${secs} segundo${secs === 1 ? "" : "s"} e tente de novo.` : " Aguarde um momento e tente de novo.";
        if (/por usuário/i.test(error.message)) {
          return `Muitas perguntas em pouco tempo.${wait}`;
        }
        return `O limite de requisições do LYNN foi atingido (muitos usuários simultâneos).${wait}`;
      }
      case "unavailable":
        return "O LYNN está indisponível no momento. Tente novamente em instantes.";
      case "timeout":
        return "O agente do LYNN demorou demais para responder. Tente de novo ou faça uma pergunta mais curta.";
      case "network":
        return "Não foi possível conectar ao LYNN. Confira LYNN_BASE_URL e a rede do servidor.";
      case "empty":
        return "O agente do LYNN não devolveu resposta. Isso costuma ocorrer quando o filtro de segurança do LYNN bloqueia o conteúdo (por exemplo, código que executa comandos do sistema operacional). Tente de novo; se persistir, reformule a pergunta ou descreva o trecho em vez de colar o código completo.";
      case "format":
        return "A resposta do LYNN veio num formato inesperado.";
      case "rejected":
        return "O LYNN recusou o pedido. Tente reformular a pergunta.";
      case "token-limit":
        return "A resposta passou do limite de tokens configurado no agente do LYNN. Um administrador precisa aumentar o limite de tokens de saída no nó LLM Chat do agente (ex.: 8.000) e publicar a versão como principal. Enquanto isso, tente um texto de erro mais curto.";
    }
  }
  return "Não foi possível gerar a resposta agora. Tente novamente.";
}

/** Transporte HTTP: recebe a URL, cabeçalhos e corpo; devolve status, corpo em texto e cabeçalhos de resposta. */
export type LynnTransport = (req: {
  url: URL;
  headers: Record<string, string>;
  body: string;
  timeoutMs: number;
  signal?: AbortSignal;
}) => Promise<{ status: number; body: string; headers?: Record<string, string> }>;

const RETRY_STATUS = new Set([502, 503, 504]);

/** Executa o agente. Repete uma vez em falha temporária do gateway (502/503/504). */
export async function runLynnAgent(
  config: LynnConfig,
  transport: LynnTransport,
  input: { content: string; timeoutMs?: number; signal?: AbortSignal; traceId?: string },
): Promise<LynnRunResult> {
  const headers: Record<string, string> = {
    "x-dta-api-key": config.apiKey,
    "x-dta-project": config.project,
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  if (input.traceId) headers["x-dta-trace-id"] = input.traceId;
  const body = JSON.stringify({ content: input.content, data: {}, dta_extras: {} });
  const timeoutMs = input.timeoutMs ?? 90_000;

  for (let attempt = 0; ; attempt++) {
    let res: Awaited<ReturnType<LynnTransport>>;
    try {
      res = await transport({ url: runUrl(config), headers, body, timeoutMs, signal: input.signal });
    } catch (error) {
      if (input.signal?.aborted) throw error;
      const message = error instanceof Error ? error.message : String(error);
      throw /ETIMEDOUT|timeout|aborted/i.test(message)
        ? new LynnError("timeout", null, "Tempo esgotado ao chamar o LYNN.")
        : new LynnError("network", null, `Falha de rede ao chamar o LYNN: ${message.slice(0, 120)}`);
    }
    if (res.status >= 200 && res.status < 300) return parseRunResponse(res.body);
    if (attempt === 0 && RETRY_STATUS.has(res.status) && !input.signal?.aborted) {
      await new Promise((r) => setTimeout(r, 1500));
      continue;
    }
    throw errorForStatus(res.status, res.headers, res.body);
  }
}

/** Transporte com o fetch do Node (para scripts fora do app). */
export const fetchTransport: LynnTransport = async ({ url, headers, body, timeoutMs, signal }) => {
  const timeout = AbortSignal.timeout(timeoutMs);
  const res = await fetch(url, { method: "POST", headers, body, signal: signal ? AbortSignal.any([signal, timeout]) : timeout, redirect: "manual" });
  const resHeaders: Record<string, string> = {};
  res.headers.forEach((value, key) => { resHeaders[key.toLowerCase()] = value; });
  return { status: res.status, body: await res.text(), headers: resHeaders };
};
