import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { ChatMessage, ConversationSummary, Source } from "./types";

export const CONVERSATIONS_PAGE = 100;
export type ConversationPage = { items: ConversationSummary[]; total: number };
/** Escapa os curingas do ILIKE para o termo ser buscado literalmente. */
const likeTerm = (term: string) => `%${term.replace(/[\\%_]/g, (ch) => "\\" + ch)}%`;
/**
 * Uma página do histórico (mais recentes primeiro), com o total para a tela saber se há mais.
 * `search` filtra pelo título no servidor, para achar conversas que ainda não foram carregadas.
 */
export async function listConversations(
  { offset = 0, limit = CONVERSATIONS_PAGE, search = "" }: { offset?: number; limit?: number; search?: string } = {},
): Promise<ConversationPage> {
  const supabase = await createClient();
  let query = supabase
    .from("ai_conversations")
    .select("id, title, updated_at", { count: "exact" })
    .order("updated_at", { ascending: false })
    .order("id", { ascending: false })
    .range(offset, offset + limit - 1);
  const term = search.trim();
  if (term) query = query.ilike("title", likeTerm(term));
  const { data, error, count } = await query;
  if (error) throw new Error("Não foi possível listar as conversas.");
  const items = (data ?? []) as ConversationSummary[];
  return { items, total: count ?? offset + items.length };
}
/** Resumo de uma conversa pelo id (a RLS garante que é do usuário); null se não existir. */
export async function getConversationSummary(id: string): Promise<ConversationSummary | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("ai_conversations").select("id, title, updated_at").eq("id", id).maybeSingle();
  return (data as ConversationSummary | null) ?? null;
}
export async function getConversationMessages(conversationId: string): Promise<ChatMessage[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ai_messages")
    .select("id, role, content, citations, created_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });
  if (error) throw new Error("Não foi possível carregar a conversa.");
  return (data ?? []).map((m) => ({
    id: m.id as string,
    role: m.role as "user" | "assistant",
    content: m.content as string,
    citations: (m.citations ?? []) as Source[],
    created_at: m.created_at as string,
  }));
}
