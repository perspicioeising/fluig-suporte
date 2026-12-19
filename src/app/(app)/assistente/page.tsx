import { Suspense } from "react";
import * as z from "zod";
import type { Metadata } from "next";
import { getConversationMessages, getConversationSummary, listConversations } from "@/modules/assistant/queries";
import { AssistantChat } from "@/modules/assistant/components/assistant-chat";
import { LoadingState } from "@/components/ui/loading-state";

export const metadata: Metadata = { title: "Assistente IA" };

type RawSearchParams = Record<string, string | string[] | undefined>;

export default function AssistantPage({ searchParams }: PageProps<"/assistente">) {
  return (
    <section className="space-y-6">

      <Suspense
        fallback={
          <LoadingState label="Carregando..." />
        }
      >
        <AssistantContent searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function AssistantContent({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const raw = await searchParams;
  const param = Array.isArray(raw.c) ? raw.c[0] : raw.c;
  const conversationId = z.uuid().safeParse(param).success ? (param as string) : null;

  // ?ask=... pré-preenche a pergunta (vem do Construtor); nunca é enviada automaticamente.
  const askParam = Array.isArray(raw.ask) ? raw.ask[0] : raw.ask;
  const initialInput = (askParam ?? "").slice(0, 500);

  const [page, active] = await Promise.all([
    listConversations(),
    conversationId ? getConversationSummary(conversationId) : Promise.resolve(null),
  ]);
  // A conversa aberta pode ser antiga (fora da primeira página): entra na lista mesmo assim.
  const activeId = active?.id ?? null;
  const conversations = active && !page.items.some((c) => c.id === active.id) ? [...page.items, active] : page.items;
  const messages = activeId ? await getConversationMessages(activeId) : [];

  return (
    <AssistantChat
      key={activeId ?? `new-${initialInput}`}
      initialConversationId={activeId}
      initialMessages={messages}
      initialConversations={conversations}
      initialTotal={page.total}
      initialLoaded={page.items.length}
      initialInput={initialInput}
    />
  );
}
