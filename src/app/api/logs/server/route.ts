import { NextResponse, type NextRequest } from "next/server";
import * as z from "zod";
import { isCrossSiteRequest } from "@/lib/security/same-origin";
import { openServerLog } from "@/modules/support/server-log";

// O log pode ter centenas de MB: a resposta vai em streaming (sem o limite de 4,5 MB) e pode levar minutos.
export const maxDuration = 300;

/** Baixa o log do servidor do ambiente (zip do Controle de log do Fluig) e repassa em streaming. */
export async function GET(request: NextRequest) {
  if (isCrossSiteRequest(request.headers)) {
    return NextResponse.json({ error: "Origem não autorizada." }, { status: 403 });
  }
  const id = z.uuid().safeParse(request.nextUrl.searchParams.get("environmentId"));
  if (!id.success) return NextResponse.json({ error: "Ambiente inválido." }, { status: 400 });

  const outcome = await openServerLog(id.data);
  if (!outcome.ok) return NextResponse.json({ error: outcome.error }, { status: outcome.status });

  const headers: Record<string, string> = {
    "Content-Type": outcome.stream.headers["content-type"] ?? "application/octet-stream",
    "Cache-Control": "no-store",
    "X-Log-File-Name": outcome.fileName,
    "X-Content-Type-Options": "nosniff",
  };
  if (outcome.stream.headers["content-length"]) headers["Content-Length"] = outcome.stream.headers["content-length"];
  return new Response(outcome.stream.body, { status: 200, headers });
}
