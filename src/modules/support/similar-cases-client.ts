"use client";

import { useEffect, useState } from "react";
import { createSignalMatcher, mergeSignalMatch, type MatchedSignal, type SignalMatch } from "@/modules/cases/signal-match";
import type { ErrorGroup } from "./log-analysis";
import { normalizeLogMessage } from "./log-citations";

/** Caso resolvido do suporte ligado a um padrão do log (resposta de /api/support/cases). */
export type SimilarCase = {
  id: string;
  kind: "erro" | "duvida" | "indefinido";
  title: string;
  problem: string | null;
  cause: string | null;
  resolution: string | null;
  answer: string | null;
  fluigVersion: string | null;
  solvedAt: string | null;
  confidence: number;
  /** Assinatura do caso que casou com o log (linha de log normalizada). */
  signal: string | null;
  /** Número do ticket: só para a equipe da plataforma e workspaces do tipo time (RLS). */
  ticket: string | null;
  /** Link na instância atual do Zendesk; null para ticket anterior à migração. */
  ticketUrl: string | null;
};

export type SimilarCasesResult = { cases: SimilarCase[]; total: number };

const TIMEOUT_MS = 20_000;
/** O índice é pedido no início da análise, em paralelo: pode esperar mais sem atrasar nada. */
const INDEX_TIMEOUT_MS = 20_000;
/** Teto de assinaturas enviadas (o servidor aceita até 500). */
const MAX_MATCHES = 500;
const EMPTY: SimilarCasesResult = { cases: [], total: 0 };

let indexCache: Promise<string[]> | null = null;
/**
 * Índice das assinaturas dos casos, buscado uma vez por sessão da página. Falha: vazio, tenta de novo
 * depois. A análise chama no INÍCIO (sem esperar), em paralelo com a leitura do arquivo: quando ela
 * termina, o índice já chegou e o servidor já carregou os casos.
 */
export function fetchCaseSignals(): Promise<string[]> {
  indexCache ??= (async () => {
    try {
      const res = await fetch("/api/support/case-signals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
        signal: AbortSignal.timeout(INDEX_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { norms?: unknown };
      return Array.isArray(data.norms) ? data.norms.filter((n): n is string => typeof n === "string") : [];
    } catch {
      indexCache = null;
      return [];
    }
  })();
  return indexCache;
}

/**
 * Assinaturas do índice que casam com os padrões do log: TODOS os padrões WARN/ERROR/FATAL, pela
 * primeira linha e pelas linhas "Caused by:". Roda no navegador; o log não sai daqui. Puro.
 */
export function matchedCaseSignals(groups: readonly Pick<ErrorGroup, "sample" | "causes">[], norms: readonly string[]): SignalMatch[] {
  if (norms.length === 0) return [];
  const matcher = createSignalMatcher(norms.map((norm) => ({ norm })));
  const matched = new Map<string, MatchedSignal>();
  const seen = new Set<string>();
  for (const g of groups)
    for (const text of [g.sample, ...(g.causes ?? [])]) {
      const norm = normalizeLogMessage(text);
      if (norm.length < 20 || seen.has(norm)) continue;
      seen.add(norm);
      for (const hit of matcher.match(norm, true)) mergeSignalMatch(matched, hit);
    }
  // Acima do teto, ficam os exatos e os de maior trecho em comum (mais específicos). Só a posição do
  // trecho vai ao servidor, não o texto do log.
  return [...matched]
    .map(([norm, m]) => ({ norm, ...m }))
    .sort((a, b) => Number(b.equal) - Number(a.equal) || b.length - a.length)
    .slice(0, MAX_MATCHES);
}

/**
 * Casos resolvidos ligados aos padrões do log. Só as assinaturas do índice que casaram saem do
 * navegador (nenhum texto do log). Falha ou base vazia: lista vazia (o cartão some).
 */
export function useSimilarCases(groups: ErrorGroup[]): SimilarCasesResult {
  const [result, setResult] = useState<SimilarCasesResult>(EMPTY);
  // Resume a análise (quantidade e primeiros padrões): não refaz a busca a cada render da mesma análise.
  const key = `${groups.length}|${groups
    .slice(0, 50)
    .map((g) => g.signature)
    .join("|")}`;
  useEffect(() => {
    let alive = true;
    void (async () => {
      // Se a busca antecipada falhou (rede, servidor lento), tenta mais uma vez. Índice vazio de verdade
      // fica em cache e não gera nova chamada.
      let norms = await fetchCaseSignals();
      if (norms.length === 0 && alive) norms = await fetchCaseSignals();
      const matches = matchedCaseSignals(groups, norms);
      if (!alive || matches.length === 0) return;
      const res = await fetch("/api/support/cases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ matches }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const data = (res.ok ? await res.json() : EMPTY) as { cases?: SimilarCase[]; total?: number };
      if (alive) setResult({ cases: Array.isArray(data.cases) ? data.cases : [], total: typeof data.total === "number" ? data.total : 0 });
    })().catch(() => undefined);
    return () => {
      alive = false;
    };
    // A chave resume os padrões (groups muda de identidade sem mudar de conteúdo).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return result;
}
