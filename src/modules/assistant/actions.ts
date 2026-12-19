"use server";

import * as z from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { listConversations, type ConversationPage } from "./queries";

export async function deleteConversation(formData: FormData): Promise<void> {
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return;
  const supabase = await createClient();
  await supabase.from("ai_conversations").delete().eq("id", id.data);
  revalidatePath("/assistente");
}

const pageInput = z.object({
  offset: z.number().int().min(0).max(100_000).catch(0),
  search: z.string().max(200).catch(""),
});
/** Próxima página do histórico (ou resultado da busca pelo título). */
export async function loadConversations(input: { offset: number; search?: string }): Promise<ConversationPage> {
  const { offset, search } = pageInput.parse(input);
  try {
    return await listConversations({ offset, search });
  } catch {
    return { items: [], total: -1 };
  }
}
