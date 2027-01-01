/**
 * Limpeza e anonimização do texto dos tickets, antes de qualquer processamento ou envio à IA.
 * Ordem: HTML → texto; corta resposta citada e e-mail encaminhado; tira assinatura, saudações e
 * rodapés automáticos; anonimiza (segredos, e-mails, CPF, CNPJ, IPs, telefones, domínios de cliente e
 * os nomes conhecidos do ticket). O trecho de log é preservado (é a evidência). Código puro.
 */
import { anonymize } from "@/modules/feedback/anonymize";
import { COMMON_FIRST_NAMES } from "./person-names";

const ENTITIES: Record<string, string> = { "&nbsp;": " ", "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&apos;": "'" };

/** HTML do Zendesk → texto, mantendo quebras de parágrafo, itens de lista e blocos de código. */
export function htmlToText(input: string): string {
  if (!/<[a-z][\s\S]*>/i.test(input)) return input;
  return input
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6]|pre|blockquote)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "- ")
    .replace(/<[^>]+>/g, "")
    .replace(/&(?:nbsp|amp|lt|gt|quot|#39|apos);/g, (m) => ENTITIES[m] ?? m)
    .replace(/&#(\d+);/g, (_m, n: string) => String.fromCharCode(Number(n)));
}

/** Onde começa a resposta citada / encaminhada (o resto do e-mail repete a conversa). */
const QUOTE_START = [
  /^\s*(?:Em|On)\s.{4,120}(?:escreveu|wrote)\s*:\s*$/im,
  /^\s*-{2,}\s*(?:Mensagem original|Original Message|Forwarded message|Mensagem encaminhada)\s*-{2,}/im,
  /^\s*(?:De|From)\s*:.+\n\s*(?:Enviad[oa](?: em)?|Sent|Data|Date)\s*:/im,
  /^\s*##-\s*(?:Digite sua resposta acima desta linha|Please type your reply above this line)/im,
];

/** Assinatura e despedida: daqui para baixo, só contato e cargo. */
const SIGNATURE_START = [
  /^\s*(?:Atenciosamente|Att\.?|Abraços?|Obrigad[oa]|Grat[oa]|Cordialmente|Saudações|Regards|Best regards|Thanks)[,!.]?\s*$/im,
  /^\s*--\s*$/m,
  /^\s*Enviado do meu (?:iPhone|Android|celular)/im,
];

/** Linhas sem conteúdo técnico (cumprimentos, avisos automáticos, rodapés de pesquisa). */
const NOISE_LINES = [
  // Ticket migrado: bloco de metadados com nome do solicitante, do agente e da organização.
  /^\s*-{2,}\s*Original Ticket Metadata\s*-{2,}/i,
  /^\s*Original (?:Requester|Agent|Submitter|Assignee) (?:Name|Email)\s*:/i,
  /^\s*Original Organization\s*:/i,
  /^\s*Source Group\s*:/i,
  /^\s*(?:Olá|Oi|Bom dia|Boa tarde|Boa noite|Prezad[oa]s?|Caro|Hello|Hi)\b[^.\n]{0,60}[,!.]?\s*$/i,
  /^\s*(?:Este é um e-mail automático|Esta mensagem foi enviada automaticamente|Não responda este e-mail)/i,
  /^\s*(?:Avalie (?:o|nosso) atendimento|Como você avalia|Responda a pesquisa)/i,
  /^\s*\[?(?:imagem|image|anexo|attachment)[^\]]*\]?\s*$/i,
];

function cutAt(text: string, patterns: RegExp[]): string {
  let end = text.length;
  for (const re of patterns) {
    const m = re.exec(text);
    // Ignora "assinatura" logo no começo (texto curto que só cumprimenta).
    if (m && m.index > 0 && m.index < end) end = m.index;
  }
  return text.slice(0, end);
}

/**
 * Texto UTF-8 que foi lido como Latin-1 em algum ponto ("usuÃ¡rios" → "usuários"). Só corrige quando
 * a releitura reduz as sequências quebradas (evita estragar texto que já está certo).
 */
export function fixMojibake(text: string): string {
  const broken = (s: string) => (s.match(/Ã[\u0080-\u00BF]|Ã[¡-ÿ]|Â[\u00A0-\u00BF]/g) ?? []).length;
  if (broken(text) === 0) return text;
  // Trecho a trecho (só caracteres até U+00FF): travessão, emoji e outros ficam como estão.
  return text.replace(/[\u0000-\u00FF]+/g, (seg) => {
    const n = broken(seg);
    if (n === 0) return seg;
    const fixed = Buffer.from(seg, "latin1").toString("utf8");
    return !fixed.includes("\uFFFD") && broken(fixed) < n ? fixed : seg;
  });
}

/** Texto limpo de um comentário (ainda sem anonimizar). */
export function cleanComment(raw: string): string {
  let t = fixMojibake(htmlToText(raw)).replace(/\r\n?/g, "\n");
  t = cutAt(t, QUOTE_START);
  t = t
    .split("\n")
    .filter((l) => !/^\s*>/.test(l))
    .join("\n");
  t = cutAt(t, SIGNATURE_START);
  t = t
    .split("\n")
    .filter((l) => !NOISE_LINES.some((re) => re.test(l)))
    .join("\n");
  return t.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * Assunto do ticket sem o prefixo entre colchetes que as equipes usam para identificar o cliente
 * ("[ONCOCLINICAS - 300-57952 - 5230851] - Erro..."), que não tem conteúdo técnico.
 */
export function cleanSubject(subject: string): string {
  return subject.replace(/^\s*(?:\[[^\]\n]{0,160}\]\s*[-–:|]?\s*)+/, "").trim();
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Telefones brasileiros e internacionais comuns: (11) 91234-5678, +55 11 3333-4444. */
/** Número de ambiente, tenant ou instância (identifica o cliente no Cloud): "ambiente 154254". */
const ENV_ID = /\b(ambiente|environment|tenant|inst[aâ]ncia|servidor|empresa)([\s:#]+(?:n[ºo°]\.?\s*|id\s*|c[oó]digo\s*)?[:#]?\s*)\d{4,}\b/giu;
/** E-mail colado em outro texto (sem espaço antes), que escapa da regra com fronteira de palavra. */
// Começa só no início de uma sequência (lookbehind): sem isso, palavras longas sem "@" (base64 em
// comentários) custam tempo quadrático.
const EMAIL_LOOSE = /(?<![\w.+%-])[\w.+%-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
/** Número pontuado em 4+ grupos (inscrição estadual, IP sem validação). Versões do Fluig têm 3 grupos. */
const DOTTED_NUMBER = /\b\d{1,3}(?:\.\d{2,3}){3,}\b/g;
const NAME = "[A-ZÀ-Ý][\\p{Ll}]+(?:\\s+(?:d[aeo]s?\\s+)?[A-ZÀ-Ý][\\p{Ll}]+){0,3}";
/** Nome de pessoa depois de saudação ("Olá, Bárbara", "Bom dia Lucas dos Santos"). */
const GREETING_NAME = new RegExp(`\\b(Ol[aá]|Oi|Bom dia|Boa tarde|Boa noite|Prezad[oa]s?|Car[oa]|Sr\\.?|Sra\\.?)(,?\\s+)(${NAME})`, "gu");
/** Nome antes de saudação ("Bárbara, boa tarde") ou depois da despedida ("Att, Maria Souza"). */
const NAME_GREETING = new RegExp(`(^|[\\n.!?]\\s*)(${NAME})(,\\s*(?:bom dia|boa tarde|boa noite|tudo bem))`, "gu");
const SIGN_OFF_NAME = new RegExp(`\\b(Att\\.?|Atenciosamente|Abra[cç]os?|Obrigad[oa]|Grat[oa])([,!.]?\\s*\\n?\\s*)(${NAME})`, "gu");
/**
 * Nome comum da lista (person-names.ts) no começo de frase, antes de vírgula ou com sobrenome:
 * "Rodrigo conforme informei", "Bárbara, boa tarde", "falei com Maria Souza".
 */
const LISTED_NAME = /(^|[\n.!?:;]\s*|\s)([A-ZÀ-Ý][\p{Ll}]{2,})((?:\s+(?:d[aeo]s?\s+)?[A-ZÀ-Ý][\p{Ll}]+){0,3})(?=[\s,.!?;:)]|$)/gu;
const PHONE = /(?:\+?55[\s.-]?)?\(?\b\d{2}\)?[\s.-]?9?\d{4}[\s.-]?\d{4}\b/g;

/**
 * Anonimiza um texto do ticket: a regra das avaliações (segredos, e-mail, CPF, CNPJ, IP, domínio de
 * URL de cliente) + telefones + os nomes conhecidos do ticket (organização, solicitante, agentes),
 * trocados por marcadores. Nomes com menos de 3 letras não são trocados (falso positivo).
 */
/**
 * Bloco de metadados que a migração do Zendesk grava num comentário interno dos tickets migrados
 * ("--- Original Ticket Metadata --- Original Requester Name: … Original Agent Name: … Source Group: …
 * Original Organization: …"). Vem em linhas, com marcador de lista ou numa linha só: sai inteiro.
 */
const META_BLOCK = /-{2,}\s*Original Ticket Metadata\s*-{2,}[^\n]*(?:\n[ \t]*(?:[-*•·]\s*)?(?:Original [A-Za-z ]{3,30}|Source Group)\s*:[^\n]*)*/gi;
const META_FIELD = /(?:^|[ \t]|[-*•·]\s*)(?:Original (?:Requester|Agent|Submitter|Assignee) (?:Name|Email)|Original Organization|Source Group)\s*:[^\n]*/gim;

export function stripTicketMetadata(text: string): string {
  return text.replace(META_BLOCK, "").replace(META_FIELD, "").replace(/\n{3,}/g, "\n\n").trim();
}

export function anonymizeTicketText(text: string, knownNames: string[] = []): string {
  let t = anonymize(stripTicketMetadata(text))
    .replace(EMAIL_LOOSE, "<e-mail>")
    .replace(DOTTED_NUMBER, "<número>")
    .replace(PHONE, "<telefone>")
    .replace(ENV_ID, "$1$2<id>")
    .replace(GREETING_NAME, "$1$2<nome>")
    .replace(NAME_GREETING, "$1<nome>$3")
    .replace(SIGN_OFF_NAME, "$1$2<nome>")
    .replace(LISTED_NAME, (m: string, pre: string, first: string, _rest: string, offset: number, all: string) =>
      // "São Paulo", "Santa Maria": lugar, não pessoa.
      COMMON_FIRST_NAMES.has(first) && !/\b(?:S[ãa]o|Santa|Santo|Vila|Rua|Av\.?|Avenida)\s*$/i.test(all.slice(Math.max(0, offset - 12), offset) + pre) ? `${pre}<nome>` : m,
    );
  const names = [...new Set(knownNames.map((n) => n.trim()).filter((n) => n.replace(/[^\p{L}]/gu, "").length >= 3))].sort((a, b) => b.length - a.length);
  for (const n of names) t = t.replace(new RegExp(`(?<![\\p{L}\\d])${escape(n)}(?![\\p{L}\\d])`, "giu"), "<nome>");
  return t;
}
