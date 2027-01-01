import { NextResponse, type NextRequest } from "next/server";
import * as z from "zod";
import { isCrossSiteRequest } from "@/lib/security/same-origin";
import { getActiveWorkspace } from "@/lib/workspace";
import { createClient } from "@/lib/supabase/server";
import { supportCasesOrEmpty } from "@/modules/cases/case-index-server";
import { matchCasesBySignals, normalizedMessages } from "@/modules/cases/case-search";
import { safeZendeskUrl } from "@/modules/cases/zendesk-link";

export const maxDuration = 30;

const Body = z.object({
  messages: z.array(z.object({ level: z.string().max(10), message: z.string().max(2000) })).max(80).catch([]),
});

/**
 * Casos resolvidos do suporte com a MESMA mensagem de erro dos padrões do log analisado. O log não
 * sai do navegador: só as mensagens representativas dos padrões (as mesmas que já viram assinatura).
 * O casamento roda aqui, para a base de casos não ir inteira ao navegador. O número do ticket só volta
 * para quem a RLS de support_case_refs libera (equipe da plataforma e workspaces do tipo time).
 */
export async function POST(request: NextRequest) {
  if (isCrossSiteRequest(request.headers)) return NextResponse.json({ error: "Origem não autorizada." }, { status: 403 });
  if (!request.headers.get("content-type")?.includes("application/json")) {
    return NextResponse.json({ error: "Content-Type deve ser application/json." }, { status: 415 });
  }
  if (Number(request.headers.get("content-length") ?? 0) > 200_000) return NextResponse.json({ error: "Requisição grande demais." }, { status: 413 });
  const workspace = await getActiveWorkspace();
  if (!workspace) return NextResponse.json({ error: "Sessão expirada. Entre novamente." }, { status: 401 });

  const parsed = Body.safeParse(await request.json().catch(() => ({})));
  const messages = parsed.success ? parsed.data.messages : [];
  const cases = await supportCasesOrEmpty();
  const hits = matchCasesBySignals(normalizedMessages(messages), cases, 8);
  if (hits.length === 0) return NextResponse.json({ cases: [] }, { headers: { "Cache-Control": "no-store" } });

  // Número do ticket com a sessão do usuário: a RLS devolve vazio para quem não pode ver.
  const supabase = await createClient();
  const { data: refs } = await supabase.from("support_case_refs").select("case_id, external_id, url").in("case_id", hits.map((h) => h.case.id));
  const ticketOf = new Map((refs ?? []).map((r) => [r.case_id as string, r.external_id as string]));
  const urlOf = new Map((refs ?? []).map((r) => [r.case_id as string, safeZendeskUrl(r.url as string | null)]));
  const out = hits.map(({ case: c, score }) => ({
    id: c.id,
    kind: c.kind,
    title: c.title,
    problem: c.problem?.value ?? null,
    cause: c.cause?.value ?? null,
    resolution: c.resolution?.value ?? null,
    answer: c.answer?.value ?? null,
    fluigVersion: c.fluigVersion,
    solvedAt: c.solvedAt,
    confidence: c.confidence,
    score,
    signal: c.signals[0]?.norm ?? null,
    ticket: ticketOf.get(c.id) ?? null,
    ticketUrl: urlOf.get(c.id) ?? null,
  }));
  return NextResponse.json({ cases: out }, { headers: { "Cache-Control": "no-store" } });
}
