import "server-only";
import { getRunnableEnvironment, buildTargetUrl, friendlyNetworkError, loadPortalCredentials } from "@/modules/environments/runtime";
import { cachedSession, forgetSession, portalLogin, rememberSession } from "@/modules/environments/portal-session";
import { safeStream, type SafeStream } from "@/lib/security/ssrf";
import { audit } from "@/lib/security/audit";
import { hitRateLimit, rateLimitMessage } from "@/lib/security/rate-limit";

/**
 * Download do log do servidor, o mesmo do Painel de controle › Segurança e acesso › Controle de
 * log (widget WCMLogControl: GET /portal/api/rest/wcm/service/userlog/downloadServerLog, que
 * responde um .zip gerado na hora). Somente leitura, com a sessão do portal. O arquivo passa em
 * streaming pelo servidor do Fluig Hubble até o navegador, sem ser gravado; a análise continua no navegador.
 */
const DOWNLOAD_PATH = "/portal/api/rest/wcm/service/userlog/downloadServerLog";

export type ServerLogOutcome =
  | { ok: true; stream: SafeStream; fileName: string }
  | { ok: false; status: number; error: string };

const looksLikeFile = (s: SafeStream) => {
  const type = (s.headers["content-type"] ?? "").toLowerCase();
  return s.status === 200 && !type.includes("text/html") && !type.includes("application/json");
};

export async function openServerLog(environmentId: string): Promise<ServerLogOutcome> {
  const found = await getRunnableEnvironment(environmentId);
  if (!found.ok) return found;
  const { env, user } = found.ctx;
  const rate = await hitRateLimit("logDownload", user.id);
  if (!rate.allowed) return { ok: false, status: 429, error: rateLimitMessage(rate.retryAfterSeconds) };

  const loaded = await loadPortalCredentials(env);
  if (!loaded.ok) return loaded;
  const url = buildTargetUrl(env, DOWNLOAD_PATH);
  if (!url.ok) return url;
  const key = `${env.id}:${loaded.credentials.username}:${loaded.credentials.tenant ?? ""}`;

  const open = (cookie: string) => safeStream({ url: url.url, headers: { Cookie: cookie, Accept: "*/*", "User-Agent": "FluigRadar/1.0" } });

  try {
    let stream: SafeStream | null = null;
    const cached = cachedSession(key);
    if (cached) {
      stream = await open(cached);
      if (!looksLikeFile(stream)) {
        await stream.body.cancel().catch(() => {});
        forgetSession(key);
        stream = null;
      }
    }
    if (!stream) {
      const session = await portalLogin(env, loaded.credentials);
      if (!session.ok) return session;
      rememberSession(key, session.cookie);
      stream = await open(session.cookie);
    }
    if (!looksLikeFile(stream)) {
      const status = stream.status;
      await stream.body.cancel().catch(() => {});
      return {
        ok: false,
        status: 502,
        error:
          status === 403 || status === 401
            ? "O usuário do portal não tem permissão para baixar o log (Controle de log exige administrador)."
            : "Este Fluig não ofereceu o arquivo de log por esse caminho. O download funciona na versão 1.8; em outras versões, envie o server.log manualmente.",
      };
    }
    const disposition = stream.headers["content-disposition"] ?? "";
    const fileName = /filename="?([^";]+)"?/i.exec(disposition)?.[1]?.replace(/[^\w.\-]/g, "_") ?? `server-${env.name.replace(/[^\w-]+/g, "_")}.zip`;
    await audit({ workspaceId: env.workspace_id, userId: user.id, environmentId: env.id, action: "log.download", detail: { file: fileName } });
    return { ok: true, stream, fileName };
  } catch (error) {
    return { ok: false, status: 502, error: friendlyNetworkError(error) };
  }
}
