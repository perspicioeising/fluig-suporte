import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Limite de uso compartilhado entre as instâncias do servidor (contador no Postgres, migration
 * 0016, função rate_limit_hit chamada só com service role). Janela fixa por chave.
 *
 * Política de falha: se a função não existir (migration não aplicada) ou o banco não responder,
 * o pedido passa (fail-open) para não derrubar o app; os limites do Supabase Auth e da Vercel
 * continuam valendo. O motivo fica no log do servidor.
 */
export type RateRule = { limit: number; windowSeconds: number };

/** Regras por tipo de ação. Valores pensados para uso humano, com folga. */
export const RATE_RULES = {
  /** Chamadas ao Fluig pelo API Tester e pelo SOAP. */
  fluigCall: { limit: 60, windowSeconds: 60 },
  /** Coleta do Monitoramento aberta na tela (a atualização automática mínima é 30 s). */
  monitoringRefresh: { limit: 20, windowSeconds: 60 },
  /** Consultas do DevTools (solicitações, datasets, busca de datasets). */
  inspector: { limit: 90, windowSeconds: 60 },
  /** Gravação de credenciais e configurações de ambiente. */
  environmentWrite: { limit: 20, windowSeconds: 60 },
  /** Chat do log (IA): por minuto e por dia. */
  logChatMinute: { limit: 12, windowSeconds: 60 },
  logChatDay: { limit: 200, windowSeconds: 86_400 },
  /** Explicação de dataset com IA (Raio-X de datasets). */
  datasetAiMinute: { limit: 6, windowSeconds: 60 },
  datasetAiDay: { limit: 150, windowSeconds: 86_400 },
  /** Uma linha de auditoria por hora para o acesso de analista TOTVS a um ambiente. */
  staffAccessAudit: { limit: 1, windowSeconds: 3600 },
  /** Download do log do servidor (arquivo grande, gerado na hora pelo Fluig). */
  logDownload: { limit: 6, windowSeconds: 600 },
  /** Gestão de clientes e membros (convites). */
  membersWrite: { limit: 30, windowSeconds: 600 },
  /** Reenvio do convite por e-mail, por pessoa convidada (evita encher a caixa de alguém). */
  inviteResend: { limit: 3, windowSeconds: 3600 },
  /**
   * Todas as chamadas de IA do app somadas (uma chave só no LYNN). Abaixo das 20 por minuto do plano
   * de desenvolvimento, com folga para chamadas feitas fora do app.
   */
  aiTenant: { limit: 18, windowSeconds: 60 },
  /** Widget do Fluig (por token): coleta ao vivo do Monitoramento e perguntas à IA. */
  widgetMonitoring: { limit: 6, windowSeconds: 60 },
  widgetAiMinute: { limit: 8, windowSeconds: 60 },
  widgetAiDay: { limit: 300, windowSeconds: 86_400 },
  /** Widget do Fluig: consultas sem IA à base (soluções oficiais e citações do log). */
  widgetData: { limit: 30, windowSeconds: 60 },
} as const satisfies Record<string, RateRule>;

export type RateBucket = keyof typeof RATE_RULES;

export type RateResult = { allowed: true } | { allowed: false; retryAfterSeconds: number };

let warned = false;

export async function hitRateLimit(bucket: RateBucket, identity: string): Promise<RateResult> {
  const rule = RATE_RULES[bucket];
  try {
    const { data, error } = await createAdminClient().rpc("rate_limit_hit", {
      p_key: `${bucket}:${identity}`,
      p_window_seconds: rule.windowSeconds,
      p_max: rule.limit,
    });
    if (error) throw error;
    const row = (Array.isArray(data) ? data[0] : data) as { allowed: boolean; reset_at: string } | undefined;
    if (!row || row.allowed) return { allowed: true };
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((Date.parse(row.reset_at) - Date.now()) / 1000)) };
  } catch (error) {
    if (!warned) {
      warned = true;
      console.warn("[rate-limit] contador indisponível; seguindo sem limite (aplique a migration 0016).", (error as Error)?.message ?? error);
    }
    return { allowed: true };
  }
}

/** Mensagem padrão para o usuário. */
export function rateLimitMessage(retryAfterSeconds: number): string {
  return retryAfterSeconds > 120
    ? "Limite de uso atingido. Tente novamente mais tarde."
    : `Muitas chamadas em pouco tempo. Aguarde ${retryAfterSeconds} s e tente de novo.`;
}
