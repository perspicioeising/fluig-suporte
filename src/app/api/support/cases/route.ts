import { NextResponse, type NextRequest } from "next/server";
import * as z from "zod";
import { isCrossSiteRequest } from "@/lib/security/same-origin";
import { getActiveWorkspace } from "@/lib/workspace";
import { createClient } from "@/lib/supabase/server";
import { supportCasesOrEmpty } from "@/modules/cases/case-index-server";
import { matchCasesBySignals, normalizedMessages } from "@/modules/cases/case-search";
import { mergeSignalMatch, rankCasesByMatchedSignals, type MatchedSignal } from "@/modules/cases/signal-match";
import { safeZendeskUrl } from "@/modules/cases/zendesk-link";

export const maxDuration = 30;
const MAX_MATCHES = 500;

/**
 * Assinaturas do índice (/api/support/case-signals) que casaram com o log, se o casamento foi exato e
 * a POSIÇÃO do trecho em comum dentro da assinatura (start/length). Só posições: o texto do log não vem.
 * Sem posição (cliente antigo) ou posição inválida, vale a assinatura inteira.
 */
const Match = z.object({
  norm: z.string().min(1).max(2000),
  equal: z.boolean(),
  start: z.number().int().min(0).max(2000).optional(),
  length: z.number().int().min(1).max(2000).optional(),
});
/**
 * Item inválido é descartado sozinho (não derruba a lista inteira). `messages` é o formato anterior
 * (mensagens dos padrões do log): uma aba aberta antes de um deploy ainda o envia e continua funcionando.
 */
const Body = z.object({
  matches: z.array(z.unknown()).max(MAX_MATCHES).catch([]).optional(),
  messages: z.array(z.object({ level: z.string().max(10), message: z.string().max(2000) })).max(80).catch([]).optional(),
});
/** Casos devolvidos (o cartão mostra alguns e abre o resto). */
const MAX_CASES = 30;

/**
 * Casos resolvidos do suporte ligados ao log analisado. O casamento roda no navegador contra todos os
 * padrões do log (ver similar-cases-client.ts); aqui chegam só as assinaturas do índice que casaram,
 * nenhum texto do log. Assinatura que não está no índice é ignorada. O número do ticket só volta para
 * quem a RLS de support_case_refs libera (equipe da plataforma e workspaces do tipo time).
 */
export async function POST(request: NextRequest) {
  if (isCrossSiteRequest(request.headers)) return NextResponse.json({ error: "Origem não autorizada." }, { status: 403 });
  if (!request.headers.get("content-type")?.includes("application/json")) {
    return NextResponse.json({ error: "Content-Type deve ser application/json." }, { status: 415 });
  }
  if (Number(request.headers.get("content-length") ?? 0) > 1_100_000) return NextResponse.json({ error: "Requisição grande demais." }, { status: 413 });
  const workspace = await getActiveWorkspace();
  if (!workspace) return NextResponse.json({ error: "Sessão expirada. Entre novamente." }, { status: 401 });

  const parsed = Body.safeParse(await request.json().catch(() => ({})));
  const body = parsed.success ? parsed.data : {};
  const matched = new Map<string, MatchedSignal>();
  for (const raw of body.matches ?? []) {
    const m = Match.safeParse(raw);
    if (m.success) mergeSignalMatch(matched, { norm: m.data.norm, equal: m.data.equal, start: m.data.start ?? 0, length: m.data.length ?? m.data.norm.length });
  }
  const cases = await supportCasesOrEmpty();
  // Formato anterior (aba antiga): casa as mensagens aqui, com as mesmas regras de especificidade.
  const all =
    matched.size === 0 && body.messages?.length
      ? matchCasesBySignals(normalizedMessages(body.messages), cases, Number.POSITIVE_INFINITY)
      : rankCasesByMatchedSignals(cases, matched, Number.POSITIVE_INFINITY);
  const hits = all.slice(0, MAX_CASES);
  if (hits.length === 0) return NextResponse.json({ cases: [], total: 0 }, { headers: { "Cache-Control": "no-store" } });

  // Número do ticket com a sessão do usuário: a RLS devolve vazio para quem não pode ver.
  const supabase = await createClient();
  const { data: refs } = await supabase.from("support_case_refs").select("case_id, external_id, url").in("case_id", hits.map((h) => h.case.id));
  const ticketOf = new Map((refs ?? []).map((r) => [r.case_id as string, r.external_id as string]));
  const urlOf = new Map((refs ?? []).map((r) => [r.case_id as string, safeZendeskUrl(r.url as string | null)]));
  const out = hits.map(({ case: c, score, signal }) => ({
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
    signal: signal ?? null,
    ticket: ticketOf.get(c.id) ?? null,
    ticketUrl: urlOf.get(c.id) ?? null,
  }));
  return NextResponse.json({ cases: out, total: all.length }, { headers: { "Cache-Control": "no-store" } });
}
