"use client";

import { useEffect, useState } from "react";
import { BookText, Code2, Minus, Send, X } from "lucide-react";
import { FloatingChatButton } from "@/components/ui/floating-chat-button";
import { cn } from "@/lib/utils";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import type { EnvironmentSummary } from "@/modules/environments/constants";
import type { BuilderEntry } from "@/modules/builder/types";
import { BuilderPanel } from "@/modules/builder/components/builder-panel";
import { InlineTester } from "@/modules/tester/components/inline-tester";
import { InlineSoapTester } from "@/modules/soap/components/inline-soap-tester";
import { EntryAssist, type AssistTab } from "./entry-assist";
import type { TestSeed } from "@/modules/builder/tester-link";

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

  const [tab, setTabState] = useState<TabId>("doc");
  const [visited, setVisited] = useState<Set<TabId>>(() => new Set<TabId>(["doc"]));
  // Valores vindos da aba Código ("Testar com estes valores").
  const [testSeed, setTestSeed] = useState<TestSeed | null>(null);
  const setTab = (next: TabId) => {
    setTabState(next);
    setVisited((v) => (v.has(next) ? v : new Set(v).add(next)));
  };
  // Fechado (conversa nova ao abrir), aberto ou minimizado (conversa preservada), como no chat do log.
  const [assist, setAssist] = useState<"closed" | "open" | "min">("closed");
  const assistOpen = assist === "open";
  const setAssistOpen = (open: boolean) => setAssist(open ? "open" : "min");
  // Muda ao fechar: remonta o painel e começa uma conversa nova na próxima abertura.
  const [assistEpoch, setAssistEpoch] = useState(0);
  const [assistTab, setAssistTab] = useState<AssistTab>("chat");
  const [testerEnvId, setTesterEnvId] = useState(activeEnvs[0]?.id ?? "");
  const [diagSeed, setDiagSeed] = useState<{ text: string; key: number }>({ text: "", key: 0 });
  const [chatSeed, setChatSeed] = useState<{ text: string; key: number }>({ text: "", key: 0 });

  // Esc minimiza (a conversa continua).
  useEffect(() => {
    if (!assistOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setAssist("min");
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [assistOpen]);

  function closeAssist() {
    setAssist("closed");
    setAssistEpoch((n) => n + 1);
    setChatSeed({ text: "", key: 0 });
    setDiagSeed({ text: "", key: 0 });
  }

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
        {/* O assistente abre pelo botão flutuante (canto inferior direito). */}
      </div>

      {/* As abas já abertas ficam montadas (só escondidas): trocar de aba não perde a resposta do
          teste nem o que foi preenchido no Código. Cada uma monta na primeira visita. */}
      <div>
        <div hidden={tab !== "doc"} className="animate-fade-in">{children}</div>

        {visited.has("test") && (
          <div hidden={tab !== "test"} className="animate-fade-in">
            {isRest && <InlineTester entry={entry} parameters={parameters} environments={environments} onDiagnose={handleDiagnose} seed={testSeed} />}
            {isSoap && (
              <InlineSoapTester
                op={builderEntry.soapOperation}
                wsdlId={builderEntry.soapWsdlId}
                serviceName={entry.name.includes(".") ? entry.name.split(".")[0] : entry.name}
                environments={environments}
                onDiagnose={handleDiagnose}
              />
            )}
          </div>
        )}

        {visited.has("code") && (
          <div hidden={tab !== "code"} className="animate-fade-in">
            <BuilderPanel
              data={builderEntry}
              environments={activeEnvs.map((e) => ({ id: e.id, name: e.name, base_url: e.base_url }))}
              showCatalogLink={false}
              onAskAssistant={handleAsk}
              onTest={
                canTest
                  ? (seed) => {
                      if (seed) setTestSeed((prev) => ({ ...seed, key: (prev?.key ?? 0) + 1 }));
                      setTab("test");
                    }
                  : undefined
              }
            />
          </div>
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
          <span className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setAssist("min")}
              title="Minimizar (Esc): a conversa continua"
              aria-label="Minimizar assistente (Esc)"
              className="rounded-md p-1.5 text-muted hover:bg-surface-2 hover:text-foreground"
            >
              <Minus className="size-4" aria-hidden />
            </button>
            <button
              type="button"
              onClick={closeAssist}
              title="Fechar (a próxima conversa começa do zero)"
              aria-label="Fechar assistente"
              className="rounded-md p-1.5 text-muted hover:bg-surface-2 hover:text-foreground"
            >
              <X className="size-4" aria-hidden />
            </button>
          </span>
        </div>
        <div className="min-h-0 flex-1">
          <EntryAssist
            key={assistEpoch}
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

      {!assistOpen && (
        <FloatingChatButton
          label={assist === "min" ? "Assistente" : "Perguntar à IA"}
          ariaLabel={assist === "min" ? "Restaurar o assistente" : "Abrir o assistente sobre esta API"}
          onClick={() => setAssist("open")}
        />
      )}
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
