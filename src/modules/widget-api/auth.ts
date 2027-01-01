import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { hitRateLimit, rateLimitMessage, type RateBucket } from "@/lib/security/rate-limit";
import type { RunnableEnvironment } from "@/modules/environments/runtime";
import { hashWidgetToken, readBearerToken } from "./token";

/**
 * Autenticação das rotas /api/widget/v1/*. Quem chama é o SERVIDOR do Fluig do cliente (Cadastro de
 * Serviços, Custom Authentication), não um navegador: não há sessão nem cookie. O token vale para
 * um único ambiente e é revogável. Respostas de erro nunca dizem se o token existe.
 */
/**
 * Resposta da API do widget. Sempre HTTP 200 com `ok` e, em erro, `status` + `error`: o Cadastro de
 * Serviços do Fluig devolve ao dataset só o corpo (`vo.getResult()`) e a documentação não garante o
 * repasse do corpo em respostas 4xx/5xx; assim a mensagem de erro sempre chega ao widget.
 */
export function widgetJson(body: Record<string, unknown>, status = 200): Response {
  const payload = status >= 400 ? { ok: false, status, ...body } : { ok: true, ...body };
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export type WidgetContext = { tokenId: string; env: RunnableEnvironment };

export async function authenticateWidget(request: Request, bucket: RateBucket): Promise<WidgetContext | Response> {
  const token = readBearerToken(request.headers.get("authorization"));
  if (!token) return widgetJson({ error: "Token do Fluig Hubble ausente ou inválido." }, 401);

  const admin = createAdminClient();
  const { data: row } = await admin
    .from("widget_tokens")
    .select("id, environment_id, revoked_at, last_used_at")
    .eq("token_hash", hashWidgetToken(token))
    .maybeSingle();
  if (!row || row.revoked_at) return widgetJson({ error: "Token do Fluig Hubble ausente ou inválido." }, 401);

  const rate = await hitRateLimit(bucket, row.id as string);
  if (!rate.allowed) return widgetJson({ error: rateLimitMessage(rate.retryAfterSeconds) }, 429);

  const { data: env } = await admin
    .from("fluig_environments")
    .select("id, workspace_id, name, base_url, auth_type, allow_write_methods, is_active")
    .eq("id", row.environment_id as string)
    .maybeSingle();
  if (!env) return widgetJson({ error: "Ambiente não encontrado no Fluig Hubble." }, 404);
  if (!env.is_active) return widgetJson({ error: "O ambiente está inativo no Fluig Hubble." }, 409);

  // Último uso: no máximo uma gravação a cada 5 minutos por token.
  const last = row.last_used_at ? Date.parse(row.last_used_at as string) : 0;
  if (Date.now() - last > 5 * 60_000) {
    await admin.from("widget_tokens").update({ last_used_at: new Date().toISOString() }).eq("id", row.id as string);
  }

  const { is_active: _active, ...runnable } = env as RunnableEnvironment & { is_active: boolean };
  void _active;
  return { tokenId: row.id as string, env: runnable };
}

/** Lê o corpo JSON com limite de tamanho (o widget manda no máximo o contexto do log). */
export async function readJsonBody(request: Request, maxBytes: number): Promise<unknown | Response> {
  if (!(request.headers.get("content-type") ?? "").toLowerCase().includes("application/json")) {
    return widgetJson({ error: "Envie Content-Type: application/json." }, 415);
  }
  const text = await request.text();
  if (text.length > maxBytes) return widgetJson({ error: "Corpo da requisição grande demais." }, 413);
  try {
    return JSON.parse(text);
  } catch {
    return widgetJson({ error: "JSON inválido." }, 400);
  }
}
