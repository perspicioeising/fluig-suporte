/**
 * Anonimiza o texto avaliado antes de gravar: a revisão é feita pela equipe da plataforma, que não
 * deve ver dado de cliente. Por cima do redactSecrets (senhas, tokens, cookies), tira e-mails, CPF,
 * CNPJ, IPs e o domínio de URLs que não são da documentação oficial. Código puro (testado).
 */
import { redactSecrets } from "@/modules/diagnostics/redact";

/** Domínios da documentação oficial: continuam visíveis (são as fontes citadas). */
const OFFICIAL_HOSTS = /(^|\.)(tdn\.totvs\.com|centraldeatendimento\.totvs\.com|api\.fluig\.com|fluig\.com|totvs\.com)$/i;

const RULES: [RegExp, string | ((m: string, ...g: string[]) => string)][] = [
  // e-mails
  [/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, "<e-mail>"],
  // CNPJ (com ou sem pontuação) antes do CPF, que é mais curto
  [/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g, "<cnpj>"],
  [/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, "<cpf>"],
  // IPv4
  [/\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g, "<ip>"],
  // Domínio de URLs fora da documentação oficial (o caminho fica, ajuda a entender o caso)
  [
    /\b(https?:\/\/)([A-Za-z0-9.-]+)(:\d+)?/g,
    (_m: string, scheme: string, host: string, port: string = "") => (OFFICIAL_HOSTS.test(host) ? `${scheme}${host}${port}` : `${scheme}<servidor>${port}`),
  ],
];

export function anonymize(input: string): string {
  let text = redactSecrets(input).text;
  for (const [re, rep] of RULES) text = text.replace(re, rep as never);
  return text;
}
