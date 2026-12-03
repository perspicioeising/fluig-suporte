"use client";

import { useEffect, useState } from "react";
import { BookText, Code2, MessageSquareText, Send, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import type { EnvironmentSummary } from "@/modules/environments/constants";
import type { BuilderEntry } from "@/modules/builder/types";
import { BuilderPanel } from "@/modules/builder/components/builder-panel";
import { InlineTester } from "@/modules/tester/components/inline-tester";
import { InlineSoapTester } from "@/modules/soap/components/inline-soap-tester";
import { EntryAssist, type AssistTab } from "./entry-assist";

type TabId = "doc" | "test" | "code";

/**
 * Detalhe da API: abas Documentação / Código / Testar ocupando a largura toda. Assistente e
 * Diagnóstico abrem sob demanda num painel lateral (não espremem o conteúdo) e continuam montados
 * para não perder a conversa. Um erro na aba Testar abre o painel já no Diagnóstico.
 */
export function EntryTabs({
  builderEntry,
  environments,
  children,
}: {
  builderEntry: BuilderEntry;
  environments: EnvironmentSummary[];
  children: React.ReactNode;
}) {
  const { entry, parameters } = builderEntry;
  const isRest = entry.kind === "rest_new" || entry.kind === "rest_old";
  const isSoap = entry.kind === "soap";
  // REST: precisa de caminho+método. SOAP: a aba sempre aparece (orienta a importar o WSDL se faltar).
  const canTest = (isRest && Boolean(entry.path && entry.http_method)) || isSoap;
  const activeEnvs = environments.filter((e) => e.is_active);

  const [tab, setTab] = useState<TabId>("doc");
  const [assistOpen, setAssistOpen] = useState(false);
  const [assistTab, setAssistTab] = useState<AssistTab>("chat");
  const [testerEnvId, setTesterEnvId] = useState(activeEnvs[0]?.id ?? "");
  const [diagSeed, setDiagSeed] = useState<{ text: string; key: number }>({ text: "", key: 0 });
  const [chatSeed, setChatSeed] = useState<{ text: string; key: number }>({ text: "", key: 0 });

  useEffect(() => {
    if (!assistOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setAssistOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [assistOpen]);

  const suggestions = buildSuggestions(entry.name, entry.kind);

  const tabs: TabItem<TabId>[] = [
    { id: "doc", label: "Documentação", icon: BookText },
    { id: "code", label: "Código", icon: Code2 },
    ...(canTest ? [{ id: "test" as const, label: "Testar", icon: Send }] : []),
  ];

  // "Pedir ajuda ao assistente" (aba Código): mesmo painel do "Perguntar à IA", com a pergunta já escrita.
  function handleAsk(question: string) {
    setChatSeed((s) => ({ text: question, key: s.key + 1 }));
    setAssistTab("chat");
    setAssistOpen(true);
  }

  function handleDiagnose(summary: string, environmentId: string) {
    setDiagSeed((s) => ({ text: summary, key: s.key + 1 }));
    setTesterEnvId(environmentId || testerEnvId);
    setAssistTab("diag");
    setAssistOpen(true);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Tabs label="Documentação, teste e código" items={tabs} value={tab} onChange={setTab} className="min-w-0 flex-1" />
        <button
          type="button"
          onClick={() => setAssistOpen((v) => !v)}
          aria-expanded={assistOpen}
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition active:scale-[0.98]",
            assistOpen ? "bg-surface-2 text-foreground" : "bg-primary text-primary-foreground hover:opacity-90",
          )}
        >
          <MessageSquareText className="size-4" aria-hidden />
          Perguntar à IA
        </button>
      </div>

      <div key={tab} className="animate-fade-in">
        <div hidden={tab !== "doc"}>{children}</div>

        {tab === "test" && isRest && (
          <InlineTester entry={entry} parameters={parameters} environments={environments} onDiagnose={handleDiagnose} />
        )}

        {tab === "test" && isSoap && (
          <InlineSoapTester
            op={builderEntry.soapOperation}
            wsdlId={builderEntry.soapWsdlId}
            serviceName={entry.name.includes(".") ? entry.name.split(".")[0] : entry.name}
            environments={environments}
            onDiagnose={handleDiagnose}
          />
        )}

        {tab === "code" && (
          <BuilderPanel
            data={builderEntry}
            environments={activeEnvs.map((e) => ({ id: e.id, name: e.name, base_url: e.base_url }))}
            showCatalogLink={false}
            onAskAssistant={handleAsk}
          />
        )}
      </div>

      {/* Painel de assistência: fica montado (oculto) para preservar a conversa entre aberturas. */}
      <aside
        aria-label="Assistente e diagnóstico"
        inert={!assistOpen}
        className={cn(
          "fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col bg-surface shadow-2xl transition-transform duration-200 motion-reduce:transition-none",
          assistOpen ? "translate-x-0" : "pointer-events-none translate-x-full",
        )}
      >
        <div className="flex items-center justify-between px-4 pt-4 pb-2">
          <div className="min-w-0">
            <p className="text-sm font-semibold">Assistente</p>
            <p className="truncate text-xs text-muted">Sobre {entry.name}</p>
          </div>
          <button type="button" onClick={() => setAssistOpen(false)} aria-label="Fechar (Esc)" className="rounded-md p-1.5 text-muted hover:bg-surface-2 hover:text-foreground">
            <X className="size-5" aria-hidden />
          </button>
        </div>
        <div className="min-h-0 flex-1">
          <EntryAssist
            tab={assistTab}
            onTab={setAssistTab}
            suggestions={suggestions}
            environmentId={testerEnvId || undefined}
            diagSeedText={diagSeed.key > 0 ? diagSeed.text : undefined}
            diagSeedKey={diagSeed.key}
            chatSeedText={chatSeed.key > 0 ? chatSeed.text : undefined}
            chatSeedKey={chatSeed.key}
          />
        </div>
      </aside>
    </div>
  );
}

/** Sugestões de pergunta já contextualizadas na API aberta. */
function buildSuggestions(name: string, kind: string): string[] {
  const base = [`Como uso ${name}? Mostre um exemplo citando a documentação.`];
  if (kind === "rest_new" || kind === "rest_old") {
    base.push(`Quais são os parâmetros obrigatórios de ${name}?`);
    base.push(`Como autenticar esta chamada REST no Fluig?`);
  } else if (kind === "soap") {
    base.push(`Quais argumentos ${name} espera e o que retorna?`);
  } else {
    base.push(`Em que evento/contexto posso usar ${name}?`);
  }
  return base;
}
