import "server-only";

import * as z from "zod";
import { getRunnableEnvironment, loadPortalCredentials } from "@/modules/environments/runtime";
import { hitRateLimit, rateLimitMessage } from "@/lib/security/rate-limit";

/**
 * Valida o usuário do app e o ambiente, aplica o limite de uso e carrega as credenciais do portal.
 * Só no servidor: fica fora dos arquivos "use server" para não virar uma ação chamável do navegador.
 */
export async function prepareInspector(environmentId: string) {
  const id = z.uuid().safeParse(environmentId);
  if (!id.success) return { ok: false as const, error: "Ambiente inválido." };
  const found = await getRunnableEnvironment(id.data);
  if (!found.ok) return { ok: false as const, error: found.error };
  const rate = await hitRateLimit("inspector", found.ctx.user.id);
  if (!rate.allowed) return { ok: false as const, error: rateLimitMessage(rate.retryAfterSeconds) };
  const loaded = await loadPortalCredentials(found.ctx.env);
  if (!loaded.ok) return { ok: false as const, error: loaded.error };
  return { ok: true as const, env: found.ctx.env, userId: found.ctx.user.id, credentials: loaded.credentials };
}
