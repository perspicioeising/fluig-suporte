/**
 * Link do ticket no Zendesk. A instância atual (totvsgestao) recebeu na migração só os tickets dos
 * últimos dois anos: ticket criado antes do corte não abre nesse endereço, então fica sem link (a
 * tela mostra só o número). Código puro.
 */
export const ZENDESK_AGENT_TICKET_URL = "https://totvsgestao.zendesk.com/agent/tickets/";

/**
 * Início do período migrado para a instância atual (data de criação do ticket). Suposição: 01/01/2025,
 * a confirmar com o time do Zendesk; trocar só aqui.
 */
export const ZENDESK_MIGRATED_SINCE = "2025-01-01";

/** URL do ticket na instância atual, ou null (número inválido ou ticket anterior à migração). */
export function zendeskTicketUrl(ticketId: string, createdAt: string | null | undefined): string | null {
  if (!/^\d{1,12}$/.test(ticketId)) return null;
  if (!createdAt || createdAt.slice(0, 10) < ZENDESK_MIGRATED_SINCE) return null;
  return `${ZENDESK_AGENT_TICKET_URL}${ticketId}`;
}

/** Só aceita de volta (do banco) link para a instância atual do Zendesk: evita link arbitrário na tela. */
export function safeZendeskUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  return /^https:\/\/totvsgestao\.zendesk\.com\/agent\/tickets\/\d{1,12}$/.test(url) ? url : null;
}
