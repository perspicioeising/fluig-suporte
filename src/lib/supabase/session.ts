import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseEnv } from "./env";

// /definir-senha: o link do convite chega com a sessão no fragmento da URL, aplicada pela própria página.
// /esqueci-senha: pedido do link de redefinição, feito por quem não consegue entrar.
// /convite: link de convite para um workspace; quem não tem conta entra ou se cadastra por ele.
const PUBLIC_PATHS = ["/login", "/signup", "/auth", "/definir-senha", "/esqueci-senha", "/convite"];

function isPublic(pathname: string) {
  return PUBLIC_PATHS.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
}

/**
 * Renova a sessão do Supabase e faz a checagem otimista de acesso.
 * A autorização real continua sendo feita no servidor e via RLS.
 */
export async function updateSession(request: NextRequest) {
  // Rotina agendada (pg_cron do Supabase) não tem sessão: a rota valida o próprio segredo (CRON_SECRET).
  if (request.nextUrl.pathname.startsWith("/api/cron/")) return NextResponse.next({ request });
  // API do widget do Fluig: quem chama é o servidor do Fluig, sem sessão; a rota valida o token.
  if (request.nextUrl.pathname.startsWith("/api/widget/")) return NextResponse.next({ request });
  let response = NextResponse.next({ request });
  const { url, anonKey } = getSupabaseEnv();

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value),
        );
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;

  if (!user && !isPublic(pathname)) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/login";
    redirectUrl.search = "";
    return NextResponse.redirect(redirectUrl);
  }

  if (user && (pathname === "/login" || pathname === "/signup")) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/dashboard";
    redirectUrl.search = "";
    return NextResponse.redirect(redirectUrl);
  }

  return response;
}
