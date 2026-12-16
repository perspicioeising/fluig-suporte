import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/modules/auth/redirect";

/**
 * Conclui o link enviado por e-mail trocando o código por uma sessão. Confirmação de cadastro segue
 * para o painel; a redefinição de senha chega com `?next=/definir-senha`. Se o link venceu ou foi
 * aberto em outro navegador (o código só vale onde foi pedido), volta com um aviso claro.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = safeNextPath(searchParams.get("next"));
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}${next ?? "/dashboard"}`);
    }
  }
  return NextResponse.redirect(next === "/definir-senha" ? `${origin}/esqueci-senha?erro=link` : `${origin}/login`);
}
