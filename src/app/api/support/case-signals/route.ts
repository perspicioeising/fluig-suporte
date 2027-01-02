import { NextResponse, type NextRequest } from "next/server";
import { isCrossSiteRequest } from "@/lib/security/same-origin";
import { getActiveWorkspace } from "@/lib/workspace";
import { supportCasesOrEmpty } from "@/modules/cases/case-index-server";
import { buildSignalIndex, GENERIC_SIGNAL_CASES } from "@/modules/cases/signal-match";

export const maxDuration = 30;

/**
 * Assinaturas de log dos casos resolvidos (linhas de log normalizadas e anonimizadas, sem o texto dos
 * casos). A análise do log roda no navegador e compara TODOS os padrões do arquivo (e suas linhas
 * "Caused by:") com este índice; só as assinaturas que casaram vão a /api/support/cases. Assinaturas
 * genéricas (presentes em muitos casos) ficam de fora: sozinhas não ligam um caso ao log.
 */
export async function POST(request: NextRequest) {
  if (isCrossSiteRequest(request.headers)) return NextResponse.json({ error: "Origem não autorizada." }, { status: 403 });
  if (!request.headers.get("content-type")?.includes("application/json")) {
    return NextResponse.json({ error: "Content-Type deve ser application/json." }, { status: 415 });
  }
  if (Number(request.headers.get("content-length") ?? 0) > 1_000) return NextResponse.json({ error: "Requisição grande demais." }, { status: 413 });
  const workspace = await getActiveWorkspace();
  if (!workspace) return NextResponse.json({ error: "Sessão expirada. Entre novamente." }, { status: 401 });
  const norms = buildSignalIndex(await supportCasesOrEmpty())
    .filter((e) => e.cases < GENERIC_SIGNAL_CASES)
    .map((e) => e.norm);
  return NextResponse.json({ norms }, { headers: { "Cache-Control": "no-store" } });
}
