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

/** Junta cabeçalhos Cookie; o mesmo nome no segundo substitui o do primeiro (o login renova a sessão). */
export function mergeCookies(...headers: string[]): string {
  const jar = new Map<string, string>();
  for (const h of headers) {
    for (const pair of h.split(/;\s*/)) {
      const i = pair.indexOf("=");
      if (i > 0) jar.set(pair.slice(0, i), pair.slice(i + 1));
    }
  }
  return [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
}

/** Código da empresa (tenant) do portal: só letras, números, hífen e sublinhado. */
export const TENANT_RE = /^[A-Za-z0-9_-]{1,40}$/;

const TENANT_MISSING =
  "Este Fluig exige a empresa (tenant) no login, comum no Fluig 1.8 com várias empresas. Em Ambientes › Credenciais, informe o código que aparece no endereço do portal (ex.: 2 em /portal/p/2/home).";

/**
 * Login no portal. Fluig 2.x aceita /portal/j_security_check direto. No Fluig 1.8 com várias
 * empresas, o login precisa ir para /portal/p/{tenant}/j_security_check, como faz o formulário do
 * próprio portal (ação relativa à página da empresa); sem isso o portal responde "Empresa não
 * encontrada" com HTTP 200. Com tenant, abre antes a página da empresa para receber a sessão dela.
 */
export async function portalLogin(
  env: Pick<RunnableEnvironment, "base_url">,
  credentials: { username: string; password: string; tenant?: string },
): Promise<{ ok: true; cookie: string } | Failure> {
  const tenant = credentials.tenant && TENANT_RE.test(credentials.tenant) ? credentials.tenant : null;
  const target = buildTargetUrl(env, tenant ? `/portal/p/${tenant}/j_security_check` : LOGIN_PATH);
  if (!target.ok) return target;
  const body = `j_username=${encodeURIComponent(credentials.username)}&j_password=${encodeURIComponent(credentials.password)}`;
  let res: SafeResponse;
  let preCookie = "";
  try {
    // Como o navegador: abre antes a página de login (da empresa, se houver) para receber a sessão
    // e envia o formulário com ela. Alguns servidores recusam o login sem a sessão iniciada.
    const page = buildTargetUrl(env, tenant ? `/portal/p/${tenant}/home` : "/portal/home");
    if (!page.ok) return page;
    try {
      const first = await safeRequest({ url: page.url, method: "GET", headers: { Accept: "text/html", "User-Agent": "FluigRadar/1.0" }, timeoutMs: TIMEOUT_MS });
      preCookie = cookieHeaderFrom(first.headers["set-cookie"]);
    } catch {
      // Sem a página, tenta o login direto (como antes).
    }
    res = await safeRequest({
      url: target.url,
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "text/html",
        "User-Agent": "FluigRadar/1.0",
        ...(preCookie ? { Cookie: preCookie } : {}),
      },
      body,
      timeoutMs: TIMEOUT_MS,
    });
  } catch (error) {
    return { ok: false, status: 502, error: friendlyNetworkError(error) };
  }
  const fresh = cookieHeaderFrom(res.headers["set-cookie"]);
  const cookie = mergeCookies(preCookie, fresh);
  const location = res.headers["location"] ?? "";
  // Sucesso: redireciona para a home com cookies de sessão. Falha: volta ao login ou sem sessão.
  const accepted = res.status >= 300 && res.status < 400 && cookie.includes("JSESSIONID") && !/login|error|erro/i.test(location);
  if (!accepted) {
    const html = res.body.toString("utf8", 0, 6000);
    if (/Empresa n[ãa]o encontrada|tenantNotSelected|Company not found/i.test(html)) {
      return {
        ok: false,
        status: 401,
        error: tenant ? `O portal não encontrou a empresa "${tenant}". Confira o código da empresa (tenant) em Ambientes › Credenciais.` : TENANT_MISSING,
      };
    }
    const where = location ? ` → ${location.split("?")[0]}` : "";
    return {
      ok: false,
      status: 401,
      error:
        `O portal recusou o login com o usuário e a senha cadastrados no ambiente (HTTP ${res.status}${where}). ` +
        "Causas comuns: senha errada ou vencida, usuário bloqueado ou inativo, troca de senha obrigatória no primeiro acesso, ou usuário que só entra por login integrado (Identity/SSO). " +
        "Teste entrar no portal pelo navegador com o mesmo usuário; uma chamada SOAP pode responder 200 mesmo com a senha errada. Confira as credenciais em Ambientes.",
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
  // Credenciais vêm de loadPortalCredentials (Basic ou as do portal guardadas à parte).
  if (!credentials || !("username" in credentials)) {
    return {
      ok: false,
      status: 400,
      error: "Esta consulta usa a sessão do portal: cadastre o usuário e a senha do portal (administrador) no ambiente.",
    };
  }
  const urls: URL[] = [];
  for (const p of paths) {
    const built = buildTargetUrl(env, p);
    if (!built.ok) return built;
    urls.push(built.url);
  }
  const key = `${env.id}:${credentials.username}:${credentials.tenant ?? ""}`;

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
    const session = await portalLogin(env, credentials);
    if (!session.ok) return session;
    cookie = session.cookie;
    const second = await run(cookie);
    rememberSession(key, cookie);
    return { ok: true, results: second.map((r) => r.out) };
  } catch (error) {
    return { ok: false, status: 502, error: friendlyNetworkError(error) };
  }
}
