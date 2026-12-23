/**
 * Versão do widget do Fluig para src/modules/assistant/actions.ts (mesmos nomes e contratos): as
 * conversas ficam neste navegador (fluig/runtime/assistant-store.ts).
 */
import type { ConversationPage } from "@/modules/assistant/queries";
import { deleteStoredConversation, listConversations } from "../runtime/assistant-store";

const PAGE = 30;

export async function deleteConversation(formData: FormData): Promise<void> {
  const id = formData.get("id");
  if (typeof id === "string" && id) deleteStoredConversation(id);
}

export async function loadConversations(input: { offset: number; search?: string }): Promise<ConversationPage> {
  const all = listConversations(input.search ?? "");
  const offset = Math.max(0, Math.floor(input.offset) || 0);
  return { items: all.slice(offset, offset + PAGE), total: all.length };
}
