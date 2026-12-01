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
import { analyzeReport, type HealthProbe, type MonitoringSnapshot } from "./analysis";
import { recordAndLoadTrend, type TrendResult } from "./history";
import { notifyAlerts } from "./notify";
import { projectDiskFull } from "./trend";

/** Endpoints do Fluig usados pelo painel (todos GET, somente leitura). */
const REPORT_PATH = "/monitoring/api/v1/statistics/report";
const LICENSE_PATH = "/license/api/v1/licenses";
const HEALTH_PATH = "/healthCheck";
/** API pública Environment v2 (Swagger em api.fluig.com): estado dos serviços de apoio. */
const MONITORS_PATH = "/environment/api/v2/monitors?expand=sucessRate";
/** Login do portal (formulário j_security_check); devolve os cookies de sessão. */
const LOGIN_PATH = "/portal/j_security_check";

const TIMEOUT_MS = 20_000;
const HEALTH_TIMEOUT_MS = 8_000;
const SESSION_TTL_MS = 10 * 60_000;
const MAX_CACHED_SESSIONS = 50;

export type MonitoringOutcome =
  | { ok: true; snapshot: MonitoringSnapshot; environmentName: string; durationMs: number; trend?: TrendResult }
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

async function login(url: URL, credentials: { username: string; password: string }): Promise<{ ok: true; cookie: string } | Failure> {
  const body = `j_username=${encodeURIComponent(credentials.username)}&j_password=${encodeURIComponent(credentials.password)}`;
  let res: SafeResponse;
  try {
    res = await safeRequest({
      url,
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

function getWithCookie(url: URL, cookie: string): Promise<SafeResponse> {
  return safeRequest({
    url,
    method: "GET",
    headers: { Accept: "application/json", "User-Agent": "FluigIntegrationStudio/1.0", Cookie: cookie },
    timeoutMs: TIMEOUT_MS,
  });
}

/** 200 com corpo JSON; qualquer outra coisa devolve undefined (sessão vencida, erro, página de login). */
function parseJson(res: SafeResponse): unknown | undefined {
  if (res.status !== 200) return undefined;
  try {
    return JSON.parse(decodeBody(res.body, res.headers["content-type"]));
  } catch {
    return undefined;
  }
}

/**
 * GET /healthCheck: público (sem autenticação), responde 200 com corpo vazio quando o Fluig está
 * de pé. Serve como verificação de disponibilidade e de latência.
 */
export async function probeHealth(env: Pick<RunnableEnvironment, "base_url">): Promise<HealthProbe> {
  const built = buildTargetUrl(env, HEALTH_PATH);
  if (!built.ok) return { ok: false, status: null, durationMs: 0, error: built.error };
  const started = Date.now();
  try {
    const res = await safeRequest({
      url: built.url,
      method: "GET",
      headers: { Accept: "*/*", "User-Agent": "FluigIntegrationStudio/1.0" },
      timeoutMs: HEALTH_TIMEOUT_MS,
      maxBytes: 64 * 1024,
    });
    return { ok: res.status >= 200 && res.status < 300, status: res.status, durationMs: Date.now() - started };
  } catch (error) {
    return { ok: false, status: null, durationMs: Date.now() - started, error: friendlyNetworkError(error) };
  }
}

function licenseErrorFor(res: SafeResponse | null): string | null {
  if (!res) return "Não foi possível consultar as licenças.";
  if (res.status === 401 || res.status === 403) return "O usuário do ambiente não tem permissão para consultar licenças.";
  if (res.status === 404) return "Este Fluig não expõe a API de licenças.";
  return `A consulta de licenças respondeu HTTP ${res.status}.`;
}

/**
 * Coleta a visão do ambiente. Separada de `fetchMonitoringReport` para ser testável sem sessão de
 * usuário. O relatório e as licenças só respondem com a sessão do portal (OAuth1 devolve 403 e Basic
 * puro, 500), então faz login com o usuário e a senha do ambiente (autenticação Basic) e busca
 * ambos em paralelo. O healthCheck roda ao lado, sem autenticação.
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
  const licenseUrl = buildTargetUrl(env, LICENSE_PATH);
  if (!licenseUrl.ok) return licenseUrl;
  const monitorsUrl = buildTargetUrl(env, MONITORS_PATH);
  if (!monitorsUrl.ok) return monitorsUrl;
  const loginUrl = buildTargetUrl(env, LOGIN_PATH);
  if (!loginUrl.ok) return loginUrl;

  const started = Date.now();
  const healthPromise = probeHealth(env);
  const cacheKey = `${env.id}:${credentials.username}`;

  let reportJson: unknown;
  let licenseRes: SafeResponse | null = null;
  let monitorsRes: SafeResponse | null = null;

  try {
    // 1. Tenta a sessão em cache.
    const cached = sessions.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      const [report, license, monitors] = await Promise.all([
        getWithCookie(reportUrl.url, cached.cookie),
        getWithCookie(licenseUrl.url, cached.cookie).catch(() => null),
        getWithCookie(monitorsUrl.url, cached.cookie).catch(() => null),
      ]);
      monitorsRes = monitors;
      reportJson = parseJson(report);
      licenseRes = license;
      if (reportJson === undefined) sessions.delete(cacheKey);
    }

    // 2. Sem sessão válida: faz login e consulta de novo.
    if (reportJson === undefined) {
      const session = await login(loginUrl.url, credentials);
      if (!session.ok) return session;
      const [report, license, monitors] = await Promise.all([
        getWithCookie(reportUrl.url, session.cookie),
        getWithCookie(licenseUrl.url, session.cookie).catch(() => null),
        getWithCookie(monitorsUrl.url, session.cookie).catch(() => null),
      ]);
      monitorsRes = monitors;
      licenseRes = license;
      reportJson = parseJson(report);
      if (reportJson === undefined) {
        if (report.status === 401 || report.status === 403) {
          return {
            ok: false,
            status: report.status,
            error: "O usuário do ambiente não tem permissão para ver o monitoramento. Use um usuário administrador do Fluig.",
          };
        }
        if (report.status === 404) {
          return {
            ok: false,
            status: 404,
            error: "O endpoint de monitoramento não existe neste ambiente (versão do Fluig sem /monitoring/api/v1/statistics/report).",
          };
        }
        return {
          ok: false,
          status: report.status >= 400 ? report.status : 502,
          error:
            report.status === 200
              ? report.truncated
                ? "A resposta do monitoramento é maior que o limite aceito."
                : "A resposta do monitoramento não é um JSON válido."
              : `O ambiente respondeu HTTP ${report.status} ao consultar o monitoramento.`,
        };
      }
      rememberSession(cacheKey, session.cookie);
    }
  } catch (error) {
    return { ok: false, status: 502, error: friendlyNetworkError(error) };
  }

  const licenseJson = licenseRes ? parseJson(licenseRes) : undefined;
  const monitorsJson = monitorsRes ? parseJson(monitorsRes) : undefined;
  const health = await healthPromise;

  try {
    const snapshot = analyzeReport(reportJson, Date.now(), {
      license: licenseJson,
      licenseError: licenseJson === undefined ? licenseErrorFor(licenseRes) : null,
      monitors: monitorsJson,
      monitorsError:
        monitorsJson === undefined
          ? monitorsRes && monitorsRes.status === 404
            ? "Este Fluig não expõe a API de monitores (Environment v2)."
            : "Não foi possível consultar o estado dos serviços de apoio."
          : null,
      health,
    });
    return { ok: true, snapshot, environmentName: env.name, durationMs: Date.now() - started };
  } catch {
    return { ok: false, status: 502, error: "A resposta não tem o formato esperado do relatório de monitoramento." };
  }
}

/** Valida sessão e papel do usuário do app, carrega as credenciais do ambiente e coleta a visão. */
export async function fetchMonitoringReport(environmentId: string): Promise<MonitoringOutcome> {
  const found = await getRunnableEnvironment(environmentId);
  if (!found.ok) return found;
  const { env } = found.ctx;

  const loaded = await loadCredentials(env);
  if (!loaded.ok) return loaded;

  const outcome = await collectReport(env, loaded.credentials);
  if (!outcome.ok) return outcome;
  // Histórico de métricas (RLS da sessão do usuário). Falha aqui nunca derruba a coleta.
  let trend: TrendResult;
  try {
    trend = await recordAndLoadTrend(found.ctx.supabase, env, outcome.snapshot);
  } catch {
    trend = { available: false, reason: "Não foi possível ler o histórico de métricas." };
  }
  // Avisos (app e Google Chat). Nunca bloqueia nem derruba a coleta.
  try {
    await notifyAlerts(env, outcome.snapshot, trend.available ? projectDiskFull(trend.points) : null);
  } catch {
    /* ignora */
  }
  return { ...outcome, trend };
}
