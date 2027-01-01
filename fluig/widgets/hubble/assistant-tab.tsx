/**
 * Aba Assistente IA do widget: a mesma tela do Fluig Hubble (conversas, busca, fontes oficiais citadas).
 * Abrir uma conversa remonta a tela com as mensagens guardadas neste navegador, como a página do
 * Fluig Hubble faz ao abrir ?c=<id>.
 */
import { useState } from "react";
import { AssistantChat } from "@/modules/assistant/components/assistant-chat";
import { conversationMessages, listConversations } from "../../runtime/assistant-store";

export function AssistantTab() {
  const [active, setActive] = useState<string | null>(null);
  const conversations = listConversations();
  return (
    <AssistantChat
      key={active ?? "nova"}
      initialConversationId={active}
      initialMessages={conversationMessages(active)}
      initialConversations={conversations}
      initialTotal={conversations.length}
      initialLoaded={conversations.length}
      syncUrl={false}
      onNavigate={setActive}
    />
  );
}
