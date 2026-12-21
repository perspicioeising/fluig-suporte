/**
 * Preparação de um ticket antes da IA: decide se ele entra (resolvido, do grupo certo, com resposta
 * da equipe), limpa e anonimiza os comentários, extrai os sinais de log e classifica por regra.
 * Código puro.
 */
import { anonymizeTicketText, cleanComment } from "./clean";
import { classifyTicket } from "./classify";
import { logSignalsOf } from "./signals";
import { CASE_GROUPS, type CaseKind, type LogSignal, type SourceTicket, type TicketComment } from "./types";

const SOLVED = new Set(["solved", "closed", "resolvido", "fechado", "encerrado"]);
const GROUPS = new Set<string>(CASE_GROUPS.map((g) => g.toLowerCase()));

export type PreparedTicket = {
  ticket: SourceTicket;
  comments: TicketComment[];
  signals: LogSignal[];
  rule: { kind: CaseKind; score: number; reasons: string[] };
};

/** Por que o ticket fica de fora (ou null se entra). */
export function skipReason(t: SourceTicket): string | null {
  if (!t.group || !GROUPS.has(t.group.toLowerCase())) return "grupo fora da lista";
  if (!SOLVED.has(t.status.toLowerCase())) return `status ${t.status}`;
  if (!t.comments.some((c) => c.author === "agente" && c.public)) return "sem resposta pública da equipe";
  return null;
}

export function prepareTicket(t: SourceTicket): { prepared: PreparedTicket | null; skip: string | null } {
  const skip = skipReason(t);
  if (skip) return { prepared: null, skip };
  // Notas internas entram (costumam ter a análise e a causa raiz), marcadas e anonimizadas como o resto.
  const comments = t.comments
    .map((c) => ({ ...c, body: anonymizeTicketText(cleanComment(c.body), t.knownNames) }))
    .filter((c) => c.body.length > 0)
    .map((c, i) => ({ ...c, id: `c${i + 1}` }));
  if (comments.length === 0) return { prepared: null, skip: "sem texto depois da limpeza" };
  const signals = logSignalsOf(comments);
  const rule = classifyTicket({ type: t.type, tags: t.tags, subject: t.subject, comments });
  return { prepared: { ticket: t, comments, signals, rule }, skip: null };
}
