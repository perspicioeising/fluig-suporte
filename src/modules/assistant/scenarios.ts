/**
 * Cenários descritos na pergunta (texto sem acentos, minúsculo) que têm artigo oficial próprio.
 * Puro: usado por retrieve.ts e pelos testes.
 */

/** HTTPS/certificado e "não sobe"/"não acessa", em qualquer ordem. */
const HTTPS_TOPIC = String.raw`(?:https|ssl|tls|certificad|\.pfx|\.p12|keystore)`;
const ACCESS_FAILURE = String.raw`(?:nao (?:e |esta |foi )?(?:inicia|iniciado|sobe|subiu|abre|abriu|carrega|acessa|conecta)|nao consigo acessar|recusad|refused|can.?t be reached|inacessivel|fora do ar|sem acesso)`;
export const HTTPS_ACCESS_FAILURE = new RegExp(`${HTTPS_TOPIC}[\\s\\S]*${ACCESS_FAILURE}|${ACCESS_FAILURE}[\\s\\S]*${HTTPS_TOPIC}`);
