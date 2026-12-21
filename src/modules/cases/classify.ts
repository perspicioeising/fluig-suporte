/**
 * Dúvida ou erro? Primeiro por regras (tipo do Zendesk, tags, stack trace, verbos de falha); só o
 * que sobra como "indefinido" vai para a IA. Cada ponto da decisão fica registrado (auditável).
 * Código puro.
 */
import { hasErrorEvidence } from "./signals";
import type { CaseKind, SourceTicket } from "./types";

const ERROR_WORDS = /\b(?:erro|error|falha|falhou|exce[cç][aã]o|n[aã]o (?:funciona|carrega|abre|inicia|sobe|envia|salva|grava)|travad[oa]|lentid[aã]o|lento|indispon[ií]vel|fora do ar|quebrou|parou|bug|crash|timeout|caiu|n[aã]o consigo)\b/i;
const QUESTION_WORDS = /\b(?:como (?:fa[cç]o|configur|criar|utiliz|usar|habilit|desabilit)|[eé] poss[ií]vel|existe (?:alguma|uma) forma|gostaria de saber|d[uú]vida|qual (?:a|o) (?:melhor|forma|procedimento)|onde (?:fica|encontro)|orienta[cç][aã]o|procedimento para)\b/i;
const ERROR_TAGS = /(?:^|_)(?:erro|error|bug|incidente|incident|falha|problema)(?:_|$)/i;
const QUESTION_TAGS = /(?:^|_)(?:duvida|dúvida|question|orientacao|orientação|consultoria|como_fazer)(?:_|$)/i;

export function classifyTicket(t: Pick<SourceTicket, "type" | "tags" | "subject" | "comments">): { kind: CaseKind; score: number; reasons: string[] } {
  let score = 0; // > 0 erro, < 0 dúvida
  const reasons: string[] = [];
  const firstCustomer = t.comments.find((c) => c.author === "cliente")?.body ?? t.comments[0]?.body ?? "";
  const all = t.comments.map((c) => c.body).join("\n");

  if (t.type === "incident" || t.type === "problem") {
    score += 2;
    reasons.push(`tipo do Zendesk: ${t.type}`);
  } else if (t.type === "question") {
    score -= 2;
    reasons.push("tipo do Zendesk: question");
  }
  if (t.tags.some((g) => ERROR_TAGS.test(g))) {
    score += 1;
    reasons.push("tag de erro");
  }
  if (t.tags.some((g) => QUESTION_TAGS.test(g))) {
    score -= 1;
    reasons.push("tag de dúvida");
  }
  if (hasErrorEvidence(all)) {
    score += 3;
    reasons.push("stack trace / linha de erro no ticket");
  }
  if (ERROR_WORDS.test(`${t.subject}\n${firstCustomer}`)) {
    score += 1;
    reasons.push("relato de falha no assunto ou na abertura");
  }
  if (QUESTION_WORDS.test(`${t.subject}\n${firstCustomer}`)) {
    score -= 2;
    reasons.push("pergunta de como fazer no assunto ou na abertura");
  }
  const kind: CaseKind = score >= 2 ? "erro" : score <= -2 ? "duvida" : "indefinido";
  return { kind, score, reasons };
}
