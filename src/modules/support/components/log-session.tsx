"use client";

import { createContext, useContext } from "react";
import type { AnalysisResult } from "../stream-reader";

/**
 * Log analisado na tela Análises, compartilhado com as outras abas (ex.: DevTools). O arquivo só
 * existe enquanto a aba do navegador está aberta; depois de recarregar, sobra o resultado salvo.
 */
export type LogSession = {
  result: AnalysisResult | null;
  file: File | null;
  /** Abre o evento da linha no explorador da aba Logs (só eventos guardados pela análise). */
  openLine: (line: number) => void;
  /** Vai para a aba Logs (ex.: para enviar um server.log). */
  goToLogs: () => void;
  /** Pede o arquivo analisado quando a análise foi restaurada sem ele (reabre o acesso salvo ou abre o seletor). */
  requestFile: () => void;
};

const LogSessionContext = createContext<LogSession | null>(null);

export const LogSessionProvider = LogSessionContext.Provider;

/** Null fora da tela Análises. */
export function useLogSession(): LogSession | null {
  return useContext(LogSessionContext);
}
