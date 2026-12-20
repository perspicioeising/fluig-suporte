import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildCitationIndex, type LogCitation } from "./log-citations";

/**
 * Pré-filtro no Postgres: só os trechos que parecem citar linha de log (nível seguido de
 * "[categoria]" ou "Caused by:"). A extração exata roda depois, em buildCitationIndex.
 */
/**
 * Também os trechos que citam mensagem sem prefixo de log: exceção com texto, "mensagem/erro:" e
 * aspas logo depois de "mensagem/erro" (ver extractQuotedMessages).
 */
const LOG_LINE_PATTERN =
  '(error|warn|warning|severe|fatal|info)\\s+\\[|caused by:|(exception|error)\\s*:|(mensagem|erro|no log)\\s*:|(mensage[mn]s?|erro|error|exceção)[^."]{0,40}["“]';
const PAGE = 1000;
/** Teto de segurança: a base atual tem ~700 trechos que passam no pré-filtro. */
const MAX_CHUNKS = 5000;
/** Etiqueta do cache: a importação da base pode invalidar com revalidateTag. */
export const LOG_CITATIONS_TAG = "kb-log-citations";

type Row = { content: string; kb_documents: { title: string | null; url: string } | null };

/**
 * Linhas de log citadas na documentação oficial importada, com os artigos que as citam.
 *
 * Em cache por algumas horas: o índice é o mesmo para todos e só muda quando a base é reimportada,
 * e a varredura por expressão regular leva ~2 s no banco (Query Performance do Supabase). Dentro de
 * "use cache" não há cookies, então a leitura usa o cliente de serviço: a base é de leitura para
 * qualquer usuário logado (RLS "using (true)") e a rota que chama isto exige sessão. Falha na
 * consulta lança erro, para não guardar uma lista vazia no cache.
 */
export async function loadLogCitations(): Promise<LogCitation[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(LOG_CITATIONS_TAG);
  const db = createAdminClient();
  const chunks: { content: string; title: string | null; url: string }[] = [];
  for (let from = 0; from < MAX_CHUNKS; from += PAGE) {
    const { data, error } = await db
      .from("kb_chunks")
      .select("content, kb_documents(title, url)")
      .filter("content", "imatch", LOG_LINE_PATTERN)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`Índice de citações indisponível (${error.code ?? "erro"}).`);
    for (const r of (data ?? []) as unknown as Row[]) {
      if (r.kb_documents?.url) chunks.push({ content: r.content, title: r.kb_documents.title, url: r.kb_documents.url });
    }
    if (!data || data.length < PAGE) break;
  }
  return buildCitationIndex(chunks);
}
