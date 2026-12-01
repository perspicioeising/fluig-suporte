"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ScrollText, Settings2, Sparkles, Stethoscope, Trash2 } from "lucide-react";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import type { AnalysisResult } from "../stream-reader";
import { clearAnalysis, loadAnalysis, saveAnalysis, type ConfigAnalyzed } from "../persistence";
import { useLogChat } from "../chat/use-log-chat";
import { correlate } from "../correlation";
import type { EvidencePackage } from "../evidence";
import { LogAnalyzer } from "./log-analyzer";
import { LogChatPanel } from "./log-chat-panel";
import type { FocusRequest } from "./log/events-explorer";
import { ConfigValidator } from "./config-validator";
import { SupportDiagnosis } from "./support-diagnosis";

type Tab = "logs" | "config" | "diag";

/** Hub de análise para o suporte: logs, configurações e diagnóstico (correlação + IA) + assistente do log. */
export function SupportTabs() {
  const [tab, setTab] = useState<Tab>("logs");
  // Estado inicial lazy: restaura a análise salva nesta aba (sessionStorage), se houver.
  const restored = useState(() => loadAnalysis())[0];
  const [logResult, setLogResult] = useState<AnalysisResult | null>(restored?.logResult ?? null);
  const [configs, setConfigs] = useState<ConfigAnalyzed[]>(restored?.configs ?? []);
  // Muda ao limpar para remontar os filhos (que têm estado interno de upload/resultado).
  const [epoch, setEpoch] = useState(0);

  const [chatOpen, setChatOpen] = useState(false);
  const [focus, setFocus] = useState<FocusRequest>(null);
  const chat = useLogChat();

  // Persiste a análise ao mudar, para não perder ao navegar para outra rota e voltar.
  useEffect(() => {
    saveAnalysis(logResult, configs);
  }, [logResult, configs]);

  function clearAll() {
    setLogResult(null);
    setConfigs([]);
    clearAnalysis();
    chat.reset();
    setChatOpen(false);
    setFocus(null);
    setEpoch((n) => n + 1);
  }

  const hasData = !!logResult || configs.length > 0;

  // Pacote de evidências compartilhado pelo assistente (mesma fonte do diagnóstico e do relatório).
  const pkg: EvidencePackage = useMemo(
    () => ({
      logAnalysis: logResult,
      configs,
      correlations: logResult ? correlate(logResult.findings, configs.map((c) => c.parsed), configs.flatMap((c) => c.issues)) : [],
    }),
    [logResult, configs],
  );

  // Clique numa evidência [L123] da IA: vai para os logs e abre o evento no explorador.
  const openLine = useCallback((line: number) => {
    setTab("logs");
    setFocus((prev) => ({ line, nonce: (prev?.nonce ?? 0) + 1 }));
    // Em telas estreitas o painel cobre a página: fecha para mostrar o evento.
    if (window.matchMedia("(max-width: 1023px)").matches) setChatOpen(false);
  }, []);

  const closeChat = useCallback(() => setChatOpen(false), []);

  // Sinaliza na aba Diagnóstico quantas evidências já existem.
  const evidenceCount = (logResult ? 1 : 0) + (configs.length > 0 ? 1 : 0);

  const tabs: TabItem<Tab>[] = [
    { id: "logs", label: "Logs (server.log)", icon: ScrollText },
    { id: "config", label: "Configurações", icon: Settings2 },
    { id: "diag", label: "Diagnóstico", icon: Stethoscope, count: evidenceCount || undefined },
  ];

  return (
    <div className={cn("gap-4", chatOpen && "@5xl/main:grid @5xl/main:grid-cols-[minmax(0,1fr)_26rem] @5xl/main:items-start")}>
      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Tabs label="Tipo de análise" items={tabs} value={tab} onChange={setTab} className="min-w-0 flex-1" />
          <div className="flex items-center gap-1">
            {hasData && (
              <button
                type="button"
                onClick={clearAll}
                className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-muted transition-colors hover:bg-surface-2 hover:text-danger"
                title="Descarta a análise atual desta aba"
              >
                <Trash2 className="size-3.5" aria-hidden />
                Limpar análise
              </button>
            )}
            {logResult && !chatOpen && (
              <button
                type="button"
                onClick={() => setChatOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-foreground transition active:scale-[0.98] hover:opacity-90"
              >
                <Sparkles className="size-4" aria-hidden />
                Perguntar à IA
              </button>
            )}
          </div>
        </div>

        {/* Mantém montado para não perder a análise já feita ao alternar. */}
        <div hidden={tab !== "logs"}>
          <LogAnalyzer key={`log-${epoch}`} onResult={setLogResult} initialResult={restored?.logResult ?? null} focus={focus} />
        </div>
        <div hidden={tab !== "config"}>
          <ConfigValidator key={`cfg-${epoch}`} onResults={setConfigs} initialFiles={restored?.configs ?? []} />
        </div>
        <div hidden={tab !== "diag"}>
          <SupportDiagnosis logResult={logResult} configs={configs} />
        </div>
      </div>

      {chatOpen && logResult && <LogChatPanel chat={chat} pkg={pkg} onClose={closeChat} onOpenLine={openLine} />}
    </div>
  );
}
