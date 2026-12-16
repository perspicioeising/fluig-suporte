"use client";

import { useEffect, useState } from "react";
import type { LogCitation } from "./log-citations";

/** Tempo máximo para buscar o índice: a análise não espera mais que isso para começar. */
const TIMEOUT_MS = 8000;

let cache: Promise<LogCitation[]> | null = null;

/**
 * Índice das linhas de log citadas na documentação oficial, buscado uma vez por sessão da página.
 * Falha (rede, base indisponível): devolve lista vazia e tenta de novo na próxima chamada.
 */
export function fetchLogCitations(): Promise<LogCitation[]> {
  cache ??= (async () => {
    try {
      const res = await fetch("/api/support/log-citations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { citations?: unknown };
      return Array.isArray(data.citations) ? (data.citations as LogCitation[]) : [];
    } catch {
      cache = null;
      return [];
    }
  })();
  return cache;
}

/** Índice de citações para a tela de resultados (vazio enquanto carrega ou se falhar). */
export function useLogCitations(): LogCitation[] {
  const [citations, setCitations] = useState<LogCitation[]>([]);
  useEffect(() => {
    let alive = true;
    void fetchLogCitations().then((list) => {
      if (alive) setCitations(list);
    });
    return () => {
      alive = false;
    };
  }, []);
  return citations;
}
