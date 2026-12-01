"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, ClipboardCopy, Download, ScrollText, Settings2, Sparkles, Stethoscope, Trash2 } from "lucide-react";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import type { AnalysisResult } from "../stream-reader";
import { clearAnalysis, loadAnalysis, saveAnalysis, type ConfigAnalyzed } from "../persistence";
import { useLogChat } from "../chat/use-log-chat";
import { correlate } from "../correlation";
import type { EvidencePackage } from "../evidence";
import { LogAnalyzer } from "./log-analyzer";
import { LogChatPanel } from "./log-chat-panel";
import type { FocusRequest } from "./log/events-explorer";
import type { SearchRequest } from "./log-results";
import { buildReport } from "../report";
import { PENDING_SEARCH_KEY, SEARCH_EVENT } from "@/modules/navigation/log-search-bridge";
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
  const [search, setSearch] = useState<SearchRequest>(null);
  const [exported, setExported] = useState(false);
  const chat = useLogChat();

  // Busca pedida pela paleta Ctrl+K (já na tela ou deixada para quando a tela abrir).
  useEffect(() => {
    const apply = (term: string) => {
      setTab("logs");
      setSearch((prev) => ({ term, nonce: (prev?.nonce ?? 0) + 1 }));
    };
    try {
      const pending = sessionStorage.getItem(PENDING_SEARCH_KEY);
      if (pending) {
        sessionStorage.removeItem(PENDING_SEARCH_KEY);
        apply(pending);
      }
    } catch {
      /* sem storage: ignora */
    }
    const onSearch = (e: Event) => apply(String((e as CustomEvent<string>).detail ?? ""));
    window.addEventListener(SEARCH_EVENT, onSearch);
    return () => window.removeEventListener(SEARCH_EVENT, onSearch);
  }, []);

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
    setChatOpen(false);
  }, []);

  const closeChat = useCallback(() => setChatOpen(false), []);

  function reportMarkdown() {
    return buildReport({ pkg, diagnosisMarkdown: null, diagnosisSources: [] });
  }

  async function copyReport() {
    try {
      await navigator.clipboard.writeText(reportMarkdown());
      setExported(true);
      setTimeout(() => setExported(false), 1600);
    } catch {
      /* sem permissão de clipboard */
    }
  }

  function downloadReport() {
    const url = URL.createObjectURL(new Blob([reportMarkdown()], { type: "text/markdown;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `relatorio-fluig-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }


  const tabs: TabItem<Tab>[] = [
    { id: "logs", label: "Logs (server.log)", icon: ScrollText },
    { id: "config", label: "Configurações", icon: Settings2 },
    { id: "diag", label: "Diagnóstico", icon: Stethoscope },
  ];

  return (
    <div>
      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Tabs label="Tipo de análise" items={tabs} value={tab} onChange={setTab} className="min-w-0 flex-1" />
          <div className="flex items-center gap-1">
            {hasData && (
              <>
                <button
                  type="button"
                  onClick={() => void copyReport()}
                  className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
                  title="Copia o relatório técnico (Markdown) para colar no ticket"
                >
                  {exported ? <Check className="size-3.5 text-success" aria-hidden /> : <ClipboardCopy className="size-3.5" aria-hidden />}
                  {exported ? "Copiado" : "Copiar relatório"}
                </button>
                <button
                  type="button"
                  onClick={downloadReport}
                  className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
                  title="Baixa o relatório técnico em Markdown"
                >
                  <Download className="size-3.5" aria-hidden />
                  Baixar .md
                </button>
              <button
                type="button"
                onClick={clearAll}
                className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-muted transition-colors hover:bg-surface-2 hover:text-danger"
                title="Descarta a análise atual desta aba"
              >
                <Trash2 className="size-3.5" aria-hidden />
                Limpar análise
              </button>
              </>
            )}
            {logResult && !chatOpen && (
              <button
                type="button"
                onClick={() => setChatOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground transition active:scale-[0.98] hover:opacity-90"
              >
                <Sparkles className="size-4" aria-hidden />
                Perguntar à IA
              </button>
            )}
          </div>
        </div>

        {/* Mantém montado para não perder a análise já feita ao alternar. */}
        <div hidden={tab !== "logs"}>
          <LogAnalyzer key={`log-${epoch}`} onResult={setLogResult} initialResult={restored?.logResult ?? null} focus={focus} search={search} />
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
