/**
 * O caso serve ao Fluig Hubble? Só entram na base casos que ajudam a diagnosticar (erro com causa ou
 * correção) ou a orientar (dúvida com resposta técnica reaproveitável), do Fluig e com evidência.
 * Pedido operacional (renomear ambiente, enviar arquivo, aplicar patch a pedido) fica de fora: a equipe
 * só executou, não há o que reaproveitar. Código puro.
 */
import { MIN_CASE_CONFIDENCE } from "./extract";
import type { ResolvedCase } from "./types";

/** Por que o caso não entra na base (ou null se entra). */
export function relevanceSkip(c: ResolvedCase): string | null {
  if (c.scope !== "fluig") return `escopo ${c.scope}: não está claro que é do Fluig`;
  if (c.usefulness === "operacional") return "pedido operacional, sem orientação reaproveitável";
  if (c.kind === "indefinido") return "tipo indefinido";
  if (c.kind === "erro" && !c.resolution && c.fixedIn.length === 0) return "erro sem solução";
  if (c.kind === "duvida" && !c.answer) return "dúvida sem resposta";
  if (c.confidence < MIN_CASE_CONFIDENCE) return `confiança ${c.confidence} abaixo de ${MIN_CASE_CONFIDENCE}`;
  return null;
}

/** Texto usado na busca (título, problema, causa, solução e resposta), já anonimizado. */
export function caseSearchText(c: Pick<ResolvedCase, "title" | "problem" | "cause" | "resolution" | "answer">): string {
  return [c.title, c.problem?.value, c.cause?.value, c.resolution?.value, c.answer?.value].filter(Boolean).join("\n");
}
