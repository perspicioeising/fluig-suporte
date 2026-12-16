import { NextResponse, type NextRequest } from "next/server";
import { isCrossSiteRequest } from "@/lib/security/same-origin";
import { getActiveWorkspace } from "@/lib/workspace";
import { loadLogCitations } from "@/modules/support/log-citations-server";

export const maxDuration = 30;

/**
 * Índice das linhas de log citadas na documentação oficial (TDN e Central). A análise do log roda
 * no navegador e compara cada padrão com este índice para indicar o artigo que cita a mesma
 * mensagem. Determinístico, sem IA. Sem corpo: o índice é o mesmo para todos os usuários.
 */
export async function POST(request: NextRequest) {
  if (isCrossSiteRequest(request.headers)) {
    return NextResponse.json({ error: "Origem não autorizada." }, { status: 403 });
  }
  if (!request.headers.get("content-type")?.includes("application/json")) {
    return NextResponse.json({ error: "Content-Type deve ser application/json." }, { status: 415 });
  }
  // Sem corpo útil: recusa corpos grandes em vez de lê-los.
  if (Number(request.headers.get("content-length") ?? 0) > 1_000) {
    return NextResponse.json({ error: "Requisição grande demais." }, { status: 413 });
  }
  const workspace = await getActiveWorkspace();
  if (!workspace) {
    return NextResponse.json({ error: "Sessão expirada. Entre novamente." }, { status: 401 });
  }
  try {
    const citations = await loadLogCitations();
    return NextResponse.json({ citations }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    // Falha na base não deve quebrar a análise: devolve vazio.
    return NextResponse.json({ citations: [] }, { headers: { "Cache-Control": "no-store" } });
  }
}
