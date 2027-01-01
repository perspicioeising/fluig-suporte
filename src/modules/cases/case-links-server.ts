import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Source } from "@/modules/assistant/types";
import { safeZendeskUrl } from "./zendesk-link";

/**
 * Troca o endereço das fontes "Caso resolvido" pelo link do ticket no Zendesk, SÓ para quem a RLS de
 * support_case_refs libera (equipe da plataforma e workspaces do tipo time). Precisa do cliente com a
 * sessão do usuário: com o cliente de serviço (widget do Fluig), a RLS não se aplica, então não chame.
 * Quem não pode ver continua com o link da Ajuda. Falha na consulta: devolve as fontes como vieram.
 */
export async function withTicketLinks<T extends Source>(userClient: SupabaseClient, sources: T[]): Promise<T[]> {
  const ids = sources.filter((s) => s.kind === "caso" && s.caseId).map((s) => s.caseId!);
  if (ids.length === 0) return sources;
  try {
    const { data, error } = await userClient.from("support_case_refs").select("case_id, external_id, url").in("case_id", ids);
    if (error || !data?.length) return sources;
    const byId = new Map(data.map((r) => [r.case_id as string, { url: safeZendeskUrl(r.url as string | null), ticket: r.external_id as string }]));
    return sources.map((s) => {
      const ref = s.caseId ? byId.get(s.caseId) : undefined;
      if (!ref) return s;
      return { ...s, url: ref.url ?? s.url, title: `${s.title} (ticket ${ref.ticket})`.slice(0, 180) };
    });
  } catch {
    return sources;
  }
}
