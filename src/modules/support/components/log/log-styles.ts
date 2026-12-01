import type { LogLevel } from "../../log-parser";
import type { Severity } from "../../known-issues";

/** Cores por nível de log (tokens semânticos do tema). */
export const LEVEL_STYLE: Record<LogLevel, string> = {
  FATAL: "text-danger",
  ERROR: "text-danger",
  WARN: "text-warning",
  INFO: "text-muted",
  DEBUG: "text-muted",
  TRACE: "text-muted",
};

/** Selo de severidade: alta = danger, média = warning, baixa = neutro. */
export const SEVERITY_STYLE: Record<Severity, string> = {
  alta: "border-danger/40 bg-danger/10 text-danger",
  media: "border-warning/40 bg-warning/10 text-warning",
  baixa: "border-border bg-surface-2 text-muted",
};

export const SEVERITY_LABEL: Record<Severity, string> = { alta: "Alta", media: "Média", baixa: "Baixa" };
