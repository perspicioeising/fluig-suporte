import "server-only";
import { safeRequest, type SafeResponse } from "@/lib/security/ssrf";
import {
  buildTargetUrl,
  decodeBody,
  friendlyNetworkError,
  getRunnableEnvironment,
  loadCredentials,
  type Credentials,
  type RunnableEnvironment,
} from "@/modules/environments/runtime";
import { analyzeReport, type MonitoringSnapshot } from "./analysis";

/** Endpoint de estatísticas do Fluig (somente leitura). */
const REPORT_PATH = "/monitoring/api/v1/statistics/report";
/** Login do portal (formulário j_security_check); devolve os cookies de sessão. */
const LOGIN_PATH = "/portal/j_security_check";
const TIMEOUT_MS = 20_000;
const SESSION_TTL_MS = 10 * 60_000;
const MAX_CACHED_SESSIONS = 50;

export type MonitoringOutcome =
  | { ok: true; snapshot: MonitoringSnapshot; environmentName: string; durationMs: number }
  | { ok: false; status: number; error: string };

type Failure = { ok: false; status: number; error: string };

/**
 * Sessões do portal reaproveitadas por alguns minutos (só em memória do servidor, nunca em
 * disco nem em log). Sem isso, a atualização automática abriria um login novo a cada coleta,
 * acumulando sessões no Fluig e inflando a contagem de usuários conectados.
 */
const sessions = new Map<string, { cookie: string; expiresAt: number }>();

function rememberSession(key: string, cookie: string) {
  if (sessions.size >= MAX_CACHED_SESSIONS) {
    const oldest = sessions.keys().next().value;
    if (oldest !== undefined) sessions.delete(oldest);
  }
  sessions.set(key, { cookie, expiresAt: Date.now() + SESSION_TTL_MS });
}

/** Monta o cabeçalho Cookie a partir dos Set-Cookie (que chegam unidos por vírgula), sem repetir. */
function cookieHeaderFrom(setCookie: string | undefined): string {
  if (!setCookie) return "";
  const attributes = /^(path|expires|domain|max-age|samesite|secure|httponly)=/i;
  const pairs = [...setCookie.matchAll(/(?:^|,\s*)([A-Za-z0-9_.-]+=[^;,\s]+)/g)]
    .map((m) => m[1])
    .filter((pair) => !attributes.test(pair));
  return [...new Set(pairs)].join("; ");
}

async function login(base: URL, credentials: { username: string; password: string }): Promise<{ ok: true; cookie: string } | Failure> {
  const body = `j_username=${encodeURIComponent(credentials.username)}&j_password=${encodeURIComponent(credentials.password)}`;
  let res: SafeResponse;
  try {
    res = await safeRequest({
      url: base,
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "text/html", "User-Agent": "FluigIntegrationStudio/1.0" },
      body,
      timeoutMs: TIMEOUT_MS,
    });
  } catch (error) {
    return { ok: false, status: 502, error: friendlyNetworkError(error) };
  }
  const cookie = cookieHeaderFrom(res.headers["set-cookie"]);
  const location = res.headers["location"] ?? "";
  // Sucesso: redireciona para a home com cookies de sessão. Falha: volta ao login ou sem sessão.
  const accepted = res.status >= 300 && res.status < 400 && cookie.includes("JSESSIONID") && !/login|error|erro/i.test(location);
  if (!accepted) {
    // Detalhe não sensível (status e caminho do redirecionamento) para o suporte entender a recusa.
    const where = location ? ` → ${location.split("?")[0]}` : "";
    return {
      ok: false,
      status: 401,
      error: `O portal recusou o login com o usuário e a senha cadastrados no ambiente (HTTP ${res.status}${where}). Confira as credenciais em Configurações.`,
    };
  }
  return { ok: true, cookie };
}

async function getReport(url: URL, cookie: string): Promise<SafeResponse> {
  return safeRequest({
    url,
    method: "GET",
    headers: { Accept: "application/json", "User-Agent": "FluigIntegrationStudio/1.0", Cookie: cookie },
    timeoutMs: TIMEOUT_MS,
  });
}

/** Resposta utilizável = 200 com corpo JSON. Qualquer outra coisa pede novo login (sessão vencida). */
function parseJson(res: SafeResponse): unknown | undefined {
  if (res.status !== 200) return undefined;
  try {
    return JSON.parse(decodeBody(res.body, res.headers["content-type"]));
  } catch {
    return undefined;
  }
}

/**
 * Coleta o relatório de um ambiente já autorizado. Separada de `fetchMonitoringReport` para ser
 * testável sem sessão de usuário. O endpoint só responde com a sessão do portal (OAuth1 devolve
 * 403 e Basic puro, 500), então faz login com o usuário e a senha do ambiente (autenticação Basic).
 */
export async function collectReport(
  env: Pick<RunnableEnvironment, "id" | "name" | "base_url" | "auth_type">,
  credentials: Credentials | null,
): Promise<MonitoringOutcome> {
  if (env.auth_type !== "basic" || !credentials || !("username" in credentials)) {
    return {
      ok: false,
      status: 400,
      error:
        "O monitoramento precisa de um ambiente com autenticação Basic (usuário e senha de administrador): o endpoint só aceita a sessão do portal, não OAuth nem token.",
    };
  }

  const reportUrl = buildTargetUrl(env, REPORT_PATH);
  if (!reportUrl.ok) return reportUrl;
  const loginUrl = buildTargetUrl(env, LOGIN_PATH);
  if (!loginUrl.ok) return loginUrl;

  const started = Date.now();
  const cacheKey = `${env.id}:${credentials.username}`;
  let json: unknown;

  try {
    // 1. Tenta a sessão em cache.
    const cached = sessions.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      const res = await getReport(reportUrl.url, cached.cookie);
      json = parseJson(res);
      if (json === undefined) sessions.delete(cacheKey);
    }

    // 2. Sem sessão válida: faz login e consulta de novo.
    if (json === undefined) {
      const session = await login(loginUrl.url, credentials);
      if (!session.ok) return session;
      const res = await getReport(reportUrl.url, session.cookie);
      json = parseJson(res);
      if (json === undefined) {
        if (res.status === 401 || res.status === 403) {
          return {
            ok: false,
            status: res.status,
            error: "O usuário do ambiente não tem permissão para ver o monitoramento. Use um usuário administrador do Fluig.",
          };
        }
        if (res.status === 404) {
          return {
            ok: false,
            status: 404,
            error: "O endpoint de monitoramento não existe neste ambiente (versão do Fluig sem /monitoring/api/v1/statistics/report).",
          };
        }
        return {
          ok: false,
          status: res.status >= 400 ? res.status : 502,
          error: res.status === 200
            ? res.truncated
              ? "A resposta do monitoramento é maior que o limite aceito."
              : "A resposta do monitoramento não é um JSON válido."
            : `O ambiente respondeu HTTP ${res.status} ao consultar o monitoramento.`,
        };
      }
      rememberSession(cacheKey, session.cookie);
    }
  } catch (error) {
    return { ok: false, status: 502, error: friendlyNetworkError(error) };
  }

  try {
    return { ok: true, snapshot: analyzeReport(json), environmentName: env.name, durationMs: Date.now() - started };
  } catch {
    return { ok: false, status: 502, error: "A resposta não tem o formato esperado do relatório de monitoramento." };
  }
}

/** Valida sessão e papel do usuário do app, carrega as credenciais do ambiente e coleta o relatório. */
export async function fetchMonitoringReport(environmentId: string): Promise<MonitoringOutcome> {
  const found = await getRunnableEnvironment(environmentId);
  if (!found.ok) return found;
  const { env } = found.ctx;

  const loaded = await loadCredentials(env);
  if (!loaded.ok) return loaded;

  return collectReport(env, loaded.credentials);
}
