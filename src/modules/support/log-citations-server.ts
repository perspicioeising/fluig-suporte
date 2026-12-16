import "server-only";
import { createClient } from "@/lib/supabase/server";
import { buildCitationIndex, type LogCitation } from "./log-citations";

/**
 * Pré-filtro no Postgres: só os trechos que parecem citar linha de log (nível seguido de
 * "[categoria]" ou "Caused by:"). A extração exata roda depois, em buildCitationIndex.
 */
const LOG_LINE_PATTERN = "(error|warn|warning|severe|fatal|info)\\s+\\[|caused by:";
const PAGE = 1000;
/** Teto de segurança: a base atual tem ~110 trechos com linhas de log. */
const MAX_CHUNKS = 5000;

type Row = { content: string; kb_documents: { title: string | null; url: string } | null };

/**
 * Linhas de log citadas na documentação oficial importada, com os artigos que as citam.
 * Usa o cliente do usuário (RLS): a base é de leitura para qualquer usuário autenticado.
 * Base indisponível: devolve lista vazia (a análise segue sem a ligação).
 */
export async function loadLogCitations(): Promise<LogCitation[]> {
  const supabase = await createClient();
  const chunks: { content: string; title: string | null; url: string }[] = [];
  for (let from = 0; from < MAX_CHUNKS; from += PAGE) {
    const { data, error } = await supabase
      .from("kb_chunks")
      .select("content, kb_documents(title, url)")
      .filter("content", "imatch", LOG_LINE_PATTERN)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) return [];
    for (const r of (data ?? []) as unknown as Row[]) {
      if (r.kb_documents?.url) chunks.push({ content: r.content, title: r.kb_documents.title, url: r.kb_documents.url });
    }
    if (!data || data.length < PAGE) break;
  }
  return buildCitationIndex(chunks);
}
