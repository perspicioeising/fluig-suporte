import { NextResponse, type NextRequest } from "next/server";
import { isCrossSiteRequest } from "@/lib/security/same-origin";
import { handleLogChat } from "@/modules/support/chat/handler";
import { LogChatRequestSchema } from "@/modules/support/chat/schemas";

/** O agente do LYNN responde de uma vez e pode levar mais que 1 min (tempo limite da chamada: 90 s). */
export const maxDuration = 120;

const MAX_BODY_BYTES = 120_000;

/** Assistente de IA do log: responde com base no resumo da análise e na documentação oficial. */
export async function POST(request: NextRequest) {
  if (isCrossSiteRequest(request.headers)) {
    return NextResponse.json({ error: "Origem não autorizada." }, { status: 403 });
  }
  if (!request.headers.get("content-type")?.includes("application/json")) {
    return NextResponse.json({ error: "Content-Type deve ser application/json." }, { status: 415 });
  }
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Requisição grande demais." }, { status: 413 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }

  const parsed = LogChatRequestSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Parâmetros inválidos." }, { status: 400 });
  }

  return handleLogChat(parsed.data, request.signal);
}
