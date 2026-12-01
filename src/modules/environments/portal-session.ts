import "server-only";
import { safeRequest, type SafeResponse } from "@/lib/security/ssrf";
import { buildTargetUrl, decodeBody, friendlyNetworkError, type Credentials, type RunnableEnvironment } from "./runtime";

/**
 * Sessão do portal do Fluig (login por j_security_check), usada por APIs que não aceitam OAuth do
 * usuário aplicativo ou exigem perfil de administrador: Monitoramento e Inspetor (processos,
 * formulários, datasets). Só leitura. A sessão fica em memória do servidor, nunca em disco nem em log.
 */

const LOGIN_PATH = "/portal/j_security_check";
const TIMEOUT_MS = 20_000;
const SESSION_TTL_MS = 10 * 60_000;
const MAX_CACHED_SESSIONS = 50;

export type Failure = { ok: false; status: number; error: string };

const sessions = new Map<string, { cookie: string; expiresAt: number }>();

export function cachedSession(key: string): string | null {
  const s = sessions.get(key);
  return s && s.expiresAt > Date.now() ? s.cookie : null;
}

export function forgetSession(key: string) {
  sessions.delete(key);
}

export function rememberSession(key: string, cookie: string) {
  if (sessions.size >= MAX_CACHED_SESSIONS) {
    const oldest = sessions.keys().next().value;
    if (oldest !== undefined) sessions.delete(oldest);
  }
  sessions.set(key, { cookie, expiresAt: Date.now() + SESSION_TTL_MS });
}

/** Monta o cabeçalho Cookie a partir dos Set-Cookie (que chegam unidos por vírgula), sem repetir. */
export function cookieHeaderFrom(setCookie: string | undefined): string {
  if (!setCookie) return "";
  const attributes = /^(path|expires|domain|max-age|samesite|secure|httponly)=/i;
  const pairs = [...setCookie.matchAll(/(?:^|,\s*)([A-Za-z0-9_.-]+=[^;,\s]+)/g)]
    .map((m) => m[1])
    .filter((pair) => !attributes.test(pair));
  return [...new Set(pairs)].join("; ");
}

export async function portalLogin(url: URL, credentials: { username: string; password: string }): Promise<{ ok: true; cookie: string } | Failure> {
  const body = `j_username=${encodeURIComponent(credentials.username)}&j_password=${encodeURIComponent(credentials.password)}`;
  let res: SafeResponse;
  try {
    res = await safeRequest({
      url,
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "text/html", "User-Agent": "FluigRadar/1.0" },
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
    const where = location ? ` → ${location.split("?")[0]}` : "";
    return {
      ok: false,
      status: 401,
      error: `O portal recusou o login com o usuário e a senha cadastrados no ambiente (HTTP ${res.status}${where}). Confira as credenciais em Ambientes.`,
    };
  }
  return { ok: true, cookie };
}

export function getWithCookie(url: URL, cookie: string, timeoutMs = TIMEOUT_MS): Promise<SafeResponse> {
  return safeRequest({
    url,
    method: "GET",
    headers: { Accept: "application/json", "User-Agent": "FluigRadar/1.0", Cookie: cookie },
    timeoutMs,
  });
}

export function loginUrl(env: Pick<RunnableEnvironment, "base_url">) {
  return buildTargetUrl(env, LOGIN_PATH);
}

/** Resposta de um GET com a sessão do portal. */
export type PortalResult = { status: number; json: unknown | undefined; text: string; durationMs: number };

const looksLikeLoginPage = (res: SafeResponse) =>
  (res.status >= 300 && res.status < 400) || (res.status === 200 && /text\/html/i.test(res.headers["content-type"] ?? "") && /j_security_check|login/i.test(res.body.toString("utf8", 0, 4000)));

/**
 * Faz vários GETs com a sessão do portal, em paralelo. Reaproveita a sessão em cache e faz login de
 * novo uma vez se ela tiver vencido. Exige ambiente Basic (usuário e senha).
 */
export async function portalGetMany(
  env: Pick<RunnableEnvironment, "id" | "base_url" | "auth_type">,
  credentials: Credentials | null,
  paths: string[],
): Promise<{ ok: true; results: PortalResult[] } | Failure> {
  if (env.auth_type !== "basic" || !credentials || !("username" in credentials)) {
    return {
      ok: false,
      status: 400,
      error: "Esta consulta usa a sessão do portal: escolha um ambiente com autenticação Basic (usuário e senha de administrador).",
    };
  }
  const urls: URL[] = [];
  for (const p of paths) {
    const built = buildTargetUrl(env, p);
    if (!built.ok) return built;
    urls.push(built.url);
  }
  const login = loginUrl(env);
  if (!login.ok) return login;
  const key = `${env.id}:${credentials.username}`;

  const run = async (cookie: string) =>
    Promise.all(
      urls.map(async (url) => {
        const t0 = Date.now();
        const res = await getWithCookie(url, cookie);
        const text = decodeBody(res.body, res.headers["content-type"]);
        let json: unknown;
        try {
          json = JSON.parse(text);
        } catch {
          json = undefined;
        }
        return { res, out: { status: res.status, json, text: text.slice(0, 200_000), durationMs: Date.now() - t0 } };
      }),
    );

  try {
    let cookie = cachedSession(key);
    if (cookie) {
      const first = await run(cookie);
      if (!first.some((r) => looksLikeLoginPage(r.res))) return { ok: true, results: first.map((r) => r.out) };
      forgetSession(key);
    }
    const session = await portalLogin(login.url, credentials);
    if (!session.ok) return session;
    cookie = session.cookie;
    const second = await run(cookie);
    rememberSession(key, cookie);
    return { ok: true, results: second.map((r) => r.out) };
  } catch (error) {
    return { ok: false, status: 502, error: friendlyNetworkError(error) };
  }
}
