"use client";

import { useEffect, useState } from "react";
import type { ErrorGroup } from "./log-analysis";

/** Caso resolvido do suporte com a mesma mensagem de um padrão do log (resposta de /api/support/cases). */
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
  signal: string | null;
  /** Número do ticket: só para a equipe da plataforma e workspaces do tipo time (RLS). */
  ticket: string | null;
  /** Link na instância atual do Zendesk; null para ticket anterior à migração. */
  ticketUrl: string | null;
};

const MAX_GROUPS = 60;
const TIMEOUT_MS = 10_000;

/**
 * Casos resolvidos ligados aos padrões de erro/aviso do log. Só as mensagens representativas dos
 * padrões saem do navegador (não o log). Falha ou base vazia: lista vazia (o cartão some).
 */
export function useSimilarCases(groups: ErrorGroup[]): SimilarCase[] {
  const [cases, setCases] = useState<SimilarCase[]>([]);
  const key = groups
    .slice(0, MAX_GROUPS)
    .map((g) => g.signature)
    .join("|");
  useEffect(() => {
    const messages = groups
      .filter((g) => g.level !== "INFO")
      .slice(0, MAX_GROUPS)
      .map((g) => ({ level: g.level, message: g.sample.slice(0, 2000) }));
    if (messages.length === 0) return;
    let alive = true;
    void fetch("/api/support/cases", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
      .then((r) => (r.ok ? r.json() : { cases: [] }))
      .then((data: { cases?: SimilarCase[] }) => {
        if (alive) setCases(Array.isArray(data.cases) ? data.cases : []);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
    // A chave resume os padrões: evita refazer a busca a cada render com a mesma análise.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return cases;
}
