import "server-only";
import { safeRequest, type SafeResponse } from "@/lib/security/ssrf";
import {
  buildTargetUrl,
  decodeBody,
  friendlyNetworkError,
  getRunnableEnvironment,
  loadPortalCredentials,
  type Credentials,
  type RunnableEnvironment,
} from "@/modules/environments/runtime";
import { hitRateLimit, rateLimitMessage } from "@/lib/security/rate-limit";
import {
  cachedSession,
  forgetSession,
  getWithCookie,
  portalLogin,
  rememberSession,
} from "@/modules/environments/portal-session";
import { analyzeReport, clusterNodeFromCookie, type HealthProbe, type MonitoringSnapshot } from "./analysis";
import { recordAndLoadTrend, type TrendResult } from "./history";
import { notifyAlerts } from "./notify";
import { projectDiskFull } from "./trend";

/** Endpoints do Fluig usados pelo painel (todos GET, somente leitura). */
const REPORT_PATH = "/monitoring/api/v1/statistics/report";
const LICENSE_PATH = "/license/api/v1/licenses";
const HEALTH_PATH = "/healthCheck";
/** API pública Environment v2 (Swagger em api.fluig.com): estado dos serviços de apoio. */
const MONITORS_PATH = "/environment/api/v2/monitors?expand=sucessRate";
/** Alternativa interna (mesmo formato { items: [{ name, status }] }) para versões sem a Environment v2. */
const MONITORS_FALLBACK_PATH = "/monitoring/api/v1/monitors/report/";

const HEALTH_TIMEOUT_MS = 8_000;

export type MonitoringOutcome =
  | { ok: true; snapshot: MonitoringSnapshot; environmentName: string; durationMs: number; trend?: TrendResult }
  | { ok: false; status: number; error: string };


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
  if (!credentials || !("username" in credentials)) {
    return {
      ok: false,
      status: 400,
      error:
        "O monitoramento usa a sessão do portal: cadastre o usuário e a senha do portal (administrador) no ambiente. OAuth e token não funcionam nesse endpoint.",
    };
  }

  const reportUrl = buildTargetUrl(env, REPORT_PATH);
  if (!reportUrl.ok) return reportUrl;
  const licenseUrl = buildTargetUrl(env, LICENSE_PATH);
  if (!licenseUrl.ok) return licenseUrl;
  const monitorsUrl = buildTargetUrl(env, MONITORS_PATH);
  if (!monitorsUrl.ok) return monitorsUrl;
  const started = Date.now();
  const healthPromise = probeHealth(env);
  const cacheKey = `${env.id}:${credentials.username}:${credentials.tenant ?? ""}`;

  let reportJson: unknown;
  let licenseRes: SafeResponse | null = null;
  let monitorsRes: SafeResponse | null = null;
  let usedCookie: string | null = null;
  try {
    // 1. Tenta a sessão em cache.
    const cachedCookie = cachedSession(cacheKey);
    if (cachedCookie) {
      const [report, license, monitors] = await Promise.all([
        getWithCookie(reportUrl.url, cachedCookie),
        getWithCookie(licenseUrl.url, cachedCookie).catch(() => null),
        getWithCookie(monitorsUrl.url, cachedCookie).catch(() => null),
      ]);
      monitorsRes = monitors;
      reportJson = parseJson(report);
      licenseRes = license;
      if (reportJson === undefined) forgetSession(cacheKey);
      else usedCookie = cachedCookie;
    }

    // 2. Sem sessão válida: faz login e consulta de novo.
    if (reportJson === undefined) {
      const session = await portalLogin(env, credentials);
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
        // Usuário sem perfil de administrador: o Fluig responde 401/403 ou manda de volta para uma
        // página (redirecionamento ou HTML) em vez do JSON do relatório.
        const html = /text\/html/i.test(report.headers["content-type"] ?? "");
        if (report.status === 401 || report.status === 403 || (report.status >= 300 && report.status < 400) || (report.status === 200 && html)) {
          return {
            ok: false,
            status: 403,
            error:
              "O login no portal funcionou, mas o usuário cadastrado não tem permissão para ver o monitoramento (/monitoring/api/v1/statistics/report). Use um usuário administrador do Fluig em Ambientes › Credenciais.",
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
      usedCookie = session.cookie;
    }
    // Sem a API Environment v2: tenta o relatório de monitores do próprio /monitoring.
    if (usedCookie && (!monitorsRes || parseJson(monitorsRes) === undefined)) {
      const fallbackUrl = buildTargetUrl(env, MONITORS_FALLBACK_PATH);
      if (fallbackUrl.ok) {
        const fallback = await getWithCookie(fallbackUrl.url, usedCookie).catch(() => null);
        if (fallback && parseJson(fallback) !== undefined) monitorsRes = fallback;
      }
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
      clusterNode: clusterNodeFromCookie(usedCookie),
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

  const rate = await hitRateLimit("monitoringRefresh", found.ctx.user.id);
  if (!rate.allowed) return { ok: false, status: 429, error: rateLimitMessage(rate.retryAfterSeconds) };

  const loaded = await loadPortalCredentials(env);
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
    await notifyAlerts(env, outcome.snapshot, trend.available ? projectDiskFull(trend.points) : null, trend.available ? trend.previous : null);
  } catch {
    /* ignora */
  }
  return { ...outcome, trend };
}
