/**
 * Motor do analisador de logs do Fluig Hubble empacotado para o widget do Fluig (scripts/build-fluig-widget.mjs
 * gera resources/js/hubble_log_engine.js, global `HubbleLogEngine`). É o mesmo código da tela de
 * Análises: o server.log é lido no navegador, em streaming, e nunca é enviado a servidor nenhum.
 * Para a IA vai só o resumo da análise e os eventos ligados à pergunta.
 */
import { analyzeLogFile, type AnalysisResult } from "@/modules/support/stream-reader";
import { buildLogChatContext, suggestQuestions } from "@/modules/support/chat/context";
import { fileFromLogResponse } from "@/modules/support/server-log-client";
import { formatLogTime } from "@/modules/support/format";

export type { AnalysisResult };

const pkgOf = (result: AnalysisResult) => ({ logAnalysis: result, configs: [], correlations: [] });

/** Analisa o arquivo; `onProgress` recebe a fração lida (0 a 1). */
export async function analyze(file: File, onProgress?: (fraction: number) => void, signal?: AbortSignal): Promise<AnalysisResult> {
  const controller = new AbortController();
  signal?.addEventListener("abort", () => controller.abort());
  return analyzeLogFile(file, (p) => onProgress?.(p.total ? p.bytesRead / p.total : 0), controller.signal);
}

/** Contexto enviado à IA junto com a pergunta (resumo + eventos relacionados, sem o log inteiro). */
export function chatContext(result: AnalysisResult, question: string): string {
  return buildLogChatContext(pkgOf(result), question);
}

export function suggestions(result: AnalysisResult): string[] {
  return suggestQuestions(pkgOf(result));
}

export function formatTime(epochMs: number | null): string {
  return epochMs === null ? "—" : formatLogTime(epochMs, false);
}

/**
 * Baixa o log do servidor pelo próprio Fluig (mesma origem, sessão do administrador logado), com o
 * mesmo endpoint do Controle de log. Em versões sem esse download, o Fluig responde erro e o widget
 * pede o arquivo.
 */
export async function downloadFromFluig(serverUrl: string, onProgress?: (bytes: number) => void): Promise<File> {
  const res = await fetch(`${serverUrl.replace(/\/$/, "")}/portal/api/rest/wcm/service/userlog/downloadServerLog`, {
    credentials: "same-origin",
    cache: "no-store",
  });
  if (!res.ok) throw new Error(res.status === 403 || res.status === 401 ? "forbidden" : "unavailable");
  const disposition = res.headers.get("content-disposition") ?? "";
  const zipName = /filename="?([^";]+)"?/i.exec(disposition)?.[1] ?? "server.zip";
  return fileFromLogResponse(res, zipName, (p) => onProgress?.(p.downloaded));
}
