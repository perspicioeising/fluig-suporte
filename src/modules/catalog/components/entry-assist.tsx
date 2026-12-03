"use client";

import { MessageSquareText, Stethoscope } from "lucide-react";
import { cn } from "@/lib/utils";
import { InlineAssistant } from "@/modules/assistant/components/inline-assistant";
import { InlineDiagnostics } from "@/modules/diagnostics/components/inline-diagnostics";

export type AssistTab = "chat" | "diag";

/**
 * Painel de assistência do detalhe da API (coluna da direita): Chat e Diagnóstico,
 * já cientes da API aberta. O Diagnóstico pode ser semeado por um erro vindo da aba Testar.
 */
export function EntryAssist({
  tab,
  onTab,
  suggestions,
  environmentId,
  diagSeedText,
  diagSeedKey,
  chatSeedText,
  chatSeedKey,
}: {
  tab: AssistTab;
  onTab: (t: AssistTab) => void;
  suggestions: string[];
  environmentId?: string;
  diagSeedText?: string;
  diagSeedKey?: number;
  /** Pergunta deixada pronta no campo do chat (ex.: "Pedir ajuda ao assistente"). */
  chatSeedText?: string;
  chatSeedKey?: number;
}) {
  const tabs: { id: AssistTab; label: string; icon: typeof MessageSquareText }[] = [
    { id: "chat", label: "Perguntas", icon: MessageSquareText },
    { id: "diag", label: "Diagnóstico", icon: Stethoscope },
  ];

  return (
    <section
      aria-label="Assistência"
      className="flex h-full min-h-0 flex-col"
    >
      <div role="tablist" aria-label="Assistente e diagnóstico" className="flex shrink-0 gap-1 px-3">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => onTab(id)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-muted transition-colors hover:text-foreground",
              tab === id && "bg-surface-2 font-medium text-foreground",
            )}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </button>
        ))}
      </div>

      {/* Mantém os dois montados (preserva conversa/resultado ao alternar); só esconde o inativo. */}
      <div className={cn("flex min-h-0 flex-1 flex-col", tab !== "chat" && "hidden")}>
        <InlineAssistant suggestions={suggestions} seedText={chatSeedText} seedKey={chatSeedKey} />
      </div>
      <div className={cn("flex min-h-0 flex-1 flex-col", tab !== "diag" && "hidden")}>
        <InlineDiagnostics environmentId={environmentId} seedText={diagSeedText} seedKey={diagSeedKey} />
      </div>
    </section>
  );
}
