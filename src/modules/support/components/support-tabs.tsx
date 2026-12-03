"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { ScanSearch, ScrollText, Settings2, Sparkles, Stethoscope, Trash2 } from "lucide-react";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import type { AnalysisResult } from "../stream-reader";
import { clearAnalysis, loadAnalysis, saveAnalysis, type ConfigAnalyzed } from "../persistence";
import { useLogChat } from "../chat/use-log-chat";
import { correlate } from "../correlation";
import type { EvidencePackage } from "../evidence";
import { LogAnalyzer } from "./log-analyzer";
import { LogChatLauncher, LogChatPanel } from "./log-chat-panel";
import type { FocusRequest } from "./log/events-explorer";
import type { SearchRequest } from "./log-results";
import { PENDING_SEARCH_KEY, SEARCH_EVENT } from "@/modules/navigation/log-search-bridge";
import { ConfigValidator } from "./config-validator";
import { SupportDiagnosis } from "./support-diagnosis";
import { LogSessionProvider, type LogSession } from "./log-session";

import type { AnalysisTab } from "../tabs";

type Tab = AnalysisTab;

/** Grava a aba em ?aba= (sem recarregar) para o link abrir no mesmo lugar. */
function syncTab(t: Tab) {
  const url = new URL(window.location.href);
  if (t === "logs") url.searchParams.delete("aba");
  else url.searchParams.set("aba", t);
  window.history.replaceState(null, "", url);
}

/**
 * Hub de análises do suporte: logs, configurações, diagnóstico (correlação + IA), assistente do log
 * e DevTools (solicitações e datasets do ambiente, renderizado no servidor e recebido como slot).
 */
export function SupportTabs({ initialTab = "logs", devtools }: { initialTab?: Tab; devtools?: ReactNode }) {
  const [tab, setTabState] = useState<Tab>(initialTab);
  const setTab = useCallback((t: Tab) => {
    setTabState(t);
    syncTab(t);
  }, []);
  // Estado inicial lazy: restaura a análise salva nesta aba (sessionStorage), se houver.
  // Zerado ao limpar: senão os filhos, ao remontar, recebiam de novo a análise antiga como inicial.
  const [restored, setRestored] = useState(() => loadAnalysis());
  const [logResult, setLogResult] = useState<AnalysisResult | null>(restored?.logResult ?? null);
  const [configs, setConfigs] = useState<ConfigAnalyzed[]>(restored?.configs ?? []);
  // Muda ao limpar para remontar os filhos (que têm estado interno de upload/resultado).
  const [epoch, setEpoch] = useState(0);

  const [chatOpen, setChatOpen] = useState(false);
  // Minimizado: o painel some, mas a conversa e o rascunho ficam (volta pelo botão flutuante).
  const [chatMin, setChatMin] = useState(false);
  const [logFile, setLogFile] = useState<File | null>(null);
  const [focus, setFocus] = useState<FocusRequest>(null);
  const [search, setSearch] = useState<SearchRequest>(null);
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
  }, [setTab]);

  // Persiste a análise ao mudar, para não perder ao navegar para outra rota e voltar.
  useEffect(() => {
    saveAnalysis(logResult, configs);
  }, [logResult, configs]);

  function clearAll() {
    setLogResult(null);
    setLogFile(null);
    setConfigs([]);
    clearAnalysis();
    setRestored(null);
    chat.reset();
    setChatOpen(false);
    setChatMin(false);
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
    // O painel cobre parte da página: minimiza para mostrar o evento (a conversa continua).
    setChatMin(true);
  }, [setTab]);

  const closeChat = useCallback(() => {
    setChatOpen(false);
    setChatMin(false);
  }, []);
  const minimizeChat = useCallback(() => setChatMin(true), []);
  const openChat = useCallback(() => {
    setChatOpen(true);
    setChatMin(false);
  }, []);

  const goToLogs = useCallback(() => setTab("logs"), [setTab]);
  const logSession: LogSession = useMemo(
    () => ({ result: logResult, file: logFile, openLine, goToLogs }),
    [logResult, logFile, openLine, goToLogs],
  );


  const tabs: TabItem<Tab>[] = [
    { id: "logs", label: "Logs (server.log)", icon: ScrollText },
    { id: "config", label: "Configurações", icon: Settings2 },
    { id: "diag", label: "Diagnóstico", icon: Stethoscope },
    { id: "devtools", label: "DevTools", icon: ScanSearch },
  ];
  // As ações do cabeçalho valem para a análise de arquivos; no DevTools não se aplicam.
  const fileTab = tab !== "devtools";

  return (
    <div>
      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Tabs label="Tipo de análise" items={tabs} value={tab} onChange={setTab} className="min-w-0 flex-1" />
          <div className="flex items-center gap-1">
            {/* Copiar/baixar o relatório fica só na aba Diagnóstico, para não repetir. */}
            {fileTab && hasData && (
              <>
              <button
                type="button"
                onClick={clearAll}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-muted transition-colors hover:bg-surface-2 hover:text-danger"
                title="Descarta a análise atual desta aba"
              >
                <Trash2 className="size-3.5" aria-hidden />
                Limpar análise
              </button>
              </>
            )}
            {fileTab && logResult && (!chatOpen || chatMin) && (
              <button
                type="button"
                onClick={openChat}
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
          <LogAnalyzer key={`log-${epoch}`} onResult={setLogResult} onFile={setLogFile} initialResult={restored?.logResult ?? null} focus={focus} search={search} />
        </div>
        <div hidden={tab !== "config"}>
          <ConfigValidator key={`cfg-${epoch}`} onResults={setConfigs} initialFiles={restored?.configs ?? []} />
        </div>
        <div hidden={tab !== "diag"}>
          <SupportDiagnosis logResult={logResult} configs={configs} />
        </div>
        {/* Só monta ao abrir: não consulta o ambiente enquanto o usuário está nos logs. */}
        {tab === "devtools" && <LogSessionProvider value={logSession}>{devtools}</LogSessionProvider>}
      </div>

      {chatOpen && logResult && (
        <LogChatPanel chat={chat} pkg={pkg} onClose={closeChat} onMinimize={minimizeChat} minimized={chatMin} onOpenLine={openLine} />
      )}
      {/* Acesso de qualquer ponto da página: abrir (fechado) ou restaurar (minimizado). */}
      {logResult && fileTab && (!chatOpen || chatMin) && (
        <LogChatLauncher
          mode={chatOpen ? "restore" : "open"}
          running={chat.running}
          messages={chat.turns.length}
          onClick={openChat}
        />
      )}
    </div>
  );
}
