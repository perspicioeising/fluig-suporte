/**
 * Agrupa casos de erro pela assinatura de log: o mesmo erro em vários tickets vira um grupo com
 * "visto em N tickets" e as causas/soluções mais frequentes primeiro. Peso estatístico: uma causa
 * confirmada em 12 tickets vale mais que uma vista uma vez. Código puro.
 */
import type { ResolvedCase } from "./types";

export type CaseGroup = {
  /** Assinatura normalizada que une os casos. */
  norm: string;
  /** Mensagem de exemplo (a do caso mais confiável). */
  message: string;
  cases: ResolvedCase[];
  /** Causas distintas, da mais vista para a menos (texto normalizado → contagem). */
  causes: { text: string; count: number }[];
};

const key = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

export function groupBySignature(cases: ResolvedCase[]): CaseGroup[] {
  const by = new Map<string, CaseGroup>();
  for (const c of cases) {
    if (c.kind !== "erro") continue;
    for (const s of c.signals) {
      const g = by.get(s.norm) ?? { norm: s.norm, message: s.message, cases: [], causes: [] };
      if (!g.cases.includes(c)) g.cases.push(c);
      by.set(s.norm, g);
    }
  }
  for (const g of by.values()) {
    g.cases.sort((a, b) => b.confidence - a.confidence);
    g.message = g.cases[0].signals.find((s) => s.norm === g.norm)?.message ?? g.message;
    const counts = new Map<string, { text: string; count: number }>();
    for (const c of g.cases) {
      if (!c.cause) continue;
      const k = key(c.cause.value);
      const e = counts.get(k) ?? { text: c.cause.value, count: 0 };
      e.count += 1;
      counts.set(k, e);
    }
    g.causes = [...counts.values()].sort((a, b) => b.count - a.count);
  }
  return [...by.values()].sort((a, b) => b.cases.length - a.cases.length);
}
