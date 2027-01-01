/**
 * Versão do widget do Fluig para src/modules/support/server-log-client.ts: o log vem direto do
 * próprio Fluig (mesma origem, sessão do administrador logado), pelo mesmo endpoint do Controle de
 * log. Não passa pelo Fluig Hubble. O resto (descompactar em streaming) é o mesmo módulo.
 */
import { fileFromLogResponse, isLogEntry, type DownloadProgress } from "@/modules/support/server-log-client";
import { serverUrl } from "../runtime/fluig";

export { fileFromLogResponse, isLogEntry, type DownloadProgress };

export const SERVER_LOG_NOTE =
  "Busca o log completo pelo Controle de log do Fluig, com a sua sessão. O zip é descompactado e analisado aqui no navegador, sem passar pelo Fluig Hubble.";

const DOWNLOAD_PATH = "/portal/api/rest/wcm/service/userlog/downloadServerLog";

export async function downloadServerLog(_environmentId: string, onProgress: (p: DownloadProgress) => void, signal: AbortSignal): Promise<File> {
  void _environmentId;
  const res = await fetch(`${serverUrl()}${DOWNLOAD_PATH}`, { credentials: "same-origin", cache: "no-store", signal });
  if (res.status === 401 || res.status === 403) throw new Error("Só um administrador do Fluig pode baixar o log do servidor.");
  const type = res.headers.get("content-type") ?? "";
  if (!res.ok || !res.body || /text\/html/i.test(type)) {
    throw new Error("Esta versão do Fluig não oferece o download do log por aqui. Selecione o arquivo server.log.");
  }
  const disposition = res.headers.get("content-disposition") ?? "";
  const zipName = /filename="?([^";]+)"?/i.exec(disposition)?.[1] ?? "server.zip";
  return fileFromLogResponse(res, zipName, onProgress);
}
