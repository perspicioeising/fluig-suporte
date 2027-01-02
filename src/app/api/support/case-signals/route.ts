import { after, NextResponse, type NextRequest } from "next/server";
import { isCrossSiteRequest } from "@/lib/security/same-origin";
import { getActiveWorkspace } from "@/lib/workspace";
import { caseSignalIndexOrEmpty, supportCasesOrEmpty } from "@/modules/cases/case-index-server";

export const maxDuration = 30;

/**
 * Assinaturas de log dos casos resolvidos (linhas de log normalizadas e anonimizadas, sem o texto dos
 * casos). A análise do log roda no navegador e compara TODOS os padrões do arquivo (e suas linhas
 * "Caused by:") com este índice; só as assinaturas que casaram vão a /api/support/cases. Assinaturas
 * genéricas (presentes em muitos casos) ficam de fora: sozinhas não ligam um caso ao log.
 *
 * O navegador pede o índice no INÍCIO da análise. Depois de responder, o servidor já carrega os casos
 * (after): quando a análise termina e /api/support/cases é chamada, eles estão no cache.
 */
export async function POST(request: NextRequest) {
  if (isCrossSiteRequest(request.headers)) return NextResponse.json({ error: "Origem não autorizada." }, { status: 403 });
  if (!request.headers.get("content-type")?.includes("application/json")) {
    return NextResponse.json({ error: "Content-Type deve ser application/json." }, { status: 415 });
  }
  if (Number(request.headers.get("content-length") ?? 0) > 1_000) return NextResponse.json({ error: "Requisição grande demais." }, { status: 413 });
  const workspace = await getActiveWorkspace();
  if (!workspace) return NextResponse.json({ error: "Sessão expirada. Entre novamente." }, { status: 401 });
  const norms = await caseSignalIndexOrEmpty();
  if (norms.length > 0) {
    after(async () => {
      await supportCasesOrEmpty();
    });
  }
  return NextResponse.json({ norms }, { headers: { "Cache-Control": "no-store" } });
}
