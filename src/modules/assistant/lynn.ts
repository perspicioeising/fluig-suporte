import "server-only";
import { randomUUID } from "node:crypto";
import { hitRateLimit } from "@/lib/security/rate-limit";
import { safeRequest } from "@/lib/security/ssrf";
import {
  LynnError,
  buildLynnContent,
  readLynnConfig,
  runLynnAgent,
  type LynnTransport,
  type Turn,
} from "./lynn-core";
import { readKbId, searchLynnKb, type KbHit } from "./lynn-kb-core";

export { friendlyAiError, isLynnConfigured } from "./lynn-core";
export type { KbHit } from "./lynn-kb-core";

/** Mesmo destino validado contra SSRF que as chamadas ao Fluig (sem seguir redirecionamento). */
const safeTransport: LynnTransport = async ({ url, headers, body, timeoutMs, signal }) => {
  const res = await safeRequest({ url, method: "POST", headers, body, timeoutMs, maxBytes: 4 * 1024 * 1024, signal });
  return { status: res.status, body: res.body.toString("utf8"), headers: res.headers };
};

/**
 * Gera a resposta com o agente do LYNN. Antes, consome o limite da tenant, compartilhado por todos
 * os usuários do app (o plano de desenvolvimento do LYNN aceita 20 requisições por minuto).
 */
export async function generateWithLynn(input: {
  system: string;
  turns: Turn[];
  signal?: AbortSignal;
  timeoutMs?: number;
  /** Rótulo do log do servidor (ex.: "assistente"). */
  label: string;
  /** ID do usuário que disparou a chamada; usado para o limite individual. */
  userId?: string;
}): Promise<string> {
  const cfg = readLynnConfig();
  if (!cfg.ok) throw new Error(cfg.error);

  // Verifica o limite por usuário e o limite global da tenant em paralelo.
  const [user, tenant] = await Promise.all([
    input.userId ? hitRateLimit("aiUser", input.userId) : Promise.resolve<{ allowed: true }>({ allowed: true }),
    hitRateLimit("aiTenant", "lynn"),
  ]);
  if (!user.allowed) {
    const secs = user.retryAfterSeconds;
    throw new LynnError("rate-limit", 429, `Limite por usuário atingido. retry=${secs}`);
  }
  if (!tenant.allowed) {
    const secs = tenant.retryAfterSeconds;
    throw new LynnError("rate-limit", 429, `Limite global da chave LYNN atingido. retry=${secs}`);
  }

  const traceId = randomUUID();
  const started = Date.now();
  try {
    const result = await runLynnAgent(cfg.config, safeTransport, {
      content: buildLynnContent({ system: input.system, turns: input.turns }),
      timeoutMs: input.timeoutMs,
      signal: input.signal,
      traceId,
    });
    // Só metadados no log: nada de pergunta, resposta ou chave.
    console.info(`[${input.label}] LYNN ok em ${Date.now() - started} ms (trace ${result.traceId ?? traceId})`);
    return result.text;
  } catch (error) {
    const detail = error instanceof LynnError ? `${error.kind}${error.status ? ` HTTP ${error.status}` : ""}` : "erro";
    console.error(`[${input.label}] LYNN falhou (${detail}) em ${Date.now() - started} ms (trace ${traceId})`);
    throw error;
  }
}

/**
 * Busca semântica na base do Hubble no LYNN (LYNN_KB_ID). É só reforço: sem configuração, sem
 * limite disponível, com erro ou lenta (8 s), devolve lista vazia e a busca por palavras segue sozinha.
 */
export async function semanticSearch(query: string, topK = 10): Promise<KbHit[]> {
  const kbId = readKbId();
  const cfg = readLynnConfig();
  if (!kbId || !cfg.ok || !query.trim()) return [];
  const tenant = await hitRateLimit("aiTenant", "lynn");
  if (!tenant.allowed) return [];
  const started = Date.now();
  try {
    const hits = await searchLynnKb(cfg.config, safeTransport, { kbId, query, topK, timeoutMs: 8000 });
    console.info(`[busca-semantica] ${hits.length} resultado(s) em ${Date.now() - started} ms`);
    return hits;
  } catch (error) {
    console.warn(`[busca-semantica] ignorada: ${error instanceof Error ? error.message.slice(0, 120) : "erro"} (${Date.now() - started} ms)`);
    return [];
  }
}

/** Mensagem de configuração ausente, para a rota responder 503 antes de qualquer trabalho. */
export function lynnConfigError(): string | null {
  const cfg = readLynnConfig();
  return cfg.ok ? null : cfg.error;
}
