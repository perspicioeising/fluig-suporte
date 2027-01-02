"use client";

import { useMemo, useState } from "react";
import { LayoutDashboard, Search, Server, type LucideIcon } from "lucide-react";
import { AlertTriangle, Bug, Power, TriangleAlert } from "lucide-react";
import { Sparkline } from "@/components/ui/sparkline";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import type { AnalysisResult } from "../stream-reader";
import type { LogLevel } from "../log-parser";
import { SLOW_SOLUTION_ID } from "../solutions-types";
import { formatLogTime } from "../format";
import { useSolutions } from "./solution-link";
import { useLogCitations } from "../log-citations-client";
import { useSimilarCases } from "../similar-cases-client";
import { SimilarCasesCard } from "./log/similar-cases-card";
import { documentedMessages } from "../documented-messages";
import { issueMatches, KNOWN_ISSUES } from "../known-issues";
import { AvailabilityCard } from "./log/availability-card";
import { CollapsibleGroup, ExpandAllToggle } from "@/components/ui/collapsible-panel";
import { EventsExplorer, type FocusRequest, type PresetRequest } from "./log/events-explorer";
import { FindingsCard } from "./log/findings-card";
import { LEVEL_STYLE } from "./log/log-styles";
import { SlowOperationsCard } from "./log/slow-operations-card";
import { UnclassifiedCard } from "./log/unclassified-card";
import { OverviewSummary } from "./log/overview-summary";
import { EnvironmentCard } from "./log/environment-card";

const LEVEL_ORDER: LogLevel[] = ["ERROR", "WARN", "INFO", "DEBUG", "TRACE", "FATAL"];

type Tone = "danger" | "warning" | "accent" | "muted";
const TONE: Record<Tone, string> = {
  danger: "text-danger",
  warning: "text-warning",
  accent: "text-accent",
  muted: "text-muted",
};

/** KPI clicável: número grande, rótulo, dica e mini gráfico opcional. */
function Kpi({
  label,
  value,
  hint,
  icon: Icon,
  tone,
  series,
  onClick,
}: {
  label: string;
  value: number;
  hint: string;
  icon: LucideIcon;
  tone: Tone;
  series?: number[];
  onClick: () => void;
}) {
  const zero = value === 0;
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex flex-col gap-1 rounded-xl bg-surface p-4 shadow-sm text-left transition hover:-translate-y-0.5 hover:border-accent/50 hover:shadow-md active:scale-[0.99]"
    >
      <span className="flex items-center gap-2 text-xs font-medium text-muted">
        <Icon className={cn("size-4", zero ? "text-muted" : TONE[tone])} aria-hidden />
        {label}
      </span>
      <span className="flex items-end justify-between gap-2">
        <span className={cn("text-3xl font-semibold tabular-nums", zero ? "text-foreground" : TONE[tone])}>
          {value.toLocaleString("pt-BR")}
        </span>
        {series && <Sparkline values={series} className={zero ? "text-muted" : TONE[tone]} />}
      </span>
      <span className="text-xs text-muted group-hover:text-foreground">{hint}</span>
    </button>
  );
}

type Tab = "geral" | "explorador" | "ambiente";

/** Pedido externo de busca por texto (vem da paleta Ctrl+K). */
export type SearchRequest = { term: string; nonce: number } | null;

/**
 * Resultado da análise de um server.log em abas: visão geral (o que exige atenção), explorador de
 * eventos (histograma, agrupamento, filtros e detalhe) e ambiente. `focus` abre um evento por linha
 * (usado pelas citações da IA).
 */
export function LogResults({
  result,
  focus = null,
  search = null,
  file = null,
  onRequestFile,
}: {
  result: AnalysisResult;
  focus?: FocusRequest;
  search?: SearchRequest;
  file?: File | null;
  /** Pede o arquivo analisado (análise restaurada sem ele). */
  onRequestFile?: () => void;
}) {
  const { summary, findings } = result;
  const counts = summary.counts;
  const solutions = useSolutions({
    // Problema com procedimento oficial na regra não busca artigo na base (ver officialSolution).
    issueIds: findings.filter((f) => !f.issue.reference).map((f) => f.issue.id),
    hasSlow: result.slowOperations.length > 0,
  });
  const citations = useLogCitations();
  const similarCases = useSimilarCases(summary.errorGroups);
  // Mensagens iguais às citadas em artigos oficiais que nenhuma regra cobre: entram em Problemas conhecidos.
  const documented = useMemo(
    () => documentedMessages(summary.errorGroups, result.citedInfo, citations, (sample) => KNOWN_ISSUES.some((k) => issueMatches(k, sample))),
    [summary.errorGroups, result.citedInfo, citations],
  );
  const documentedKeys = useMemo(() => new Set(documented.map((d) => d.key)), [documented]);

  const [tab, setTab] = useState<Tab>("geral");
  const [seenNonce, setSeenNonce] = useState(0);
  const [preset, setPreset] = useState<PresetRequest>(null);
  const [seenSearch, setSeenSearch] = useState(0);
  if (search && search.nonce !== seenSearch) {
    setSeenSearch(search.nonce);
    setPreset((p) => ({ mode: "todos", term: search.term, nonce: (p?.nonce ?? 0) + 1 }));
    setTab("explorador");
  }
  const openExplorer = (mode: "todos" | "erros" | "avisos") => {
    setPreset((p) => ({ mode, nonce: (p?.nonce ?? 0) + 1 }));
    setTab("explorador");
  };
  const errorTotal = counts.ERROR + counts.FATAL;
  const restartCount = summary.availability.restarts.length;
  // Pedido de foco externo: leva para o explorador (padrão "ajustar estado durante a renderização").
  if (focus && focus.nonce !== seenNonce) {
    setSeenNonce(focus.nonce);
    setTab("explorador");
  }

  // Visão geral em acordeões, fechados por padrão; "Expandir todos" abre o grupo inteiro.
  const [expand, setExpand] = useState({ open: false, nonce: 0 });
  // KPI "Reinícios"/"Problemas": vai para a Visão geral já com os cartões abertos.
  function openOverview() {
    setTab("geral");
    setExpand((e) => ({ open: true, nonce: e.nonce + 1 }));
  }

  const tabs: TabItem<Tab>[] = [
    { id: "geral", label: "Visão geral", icon: LayoutDashboard, count: findings.length + documented.length + result.slowOperations.length || undefined },
    { id: "explorador", label: "Explorador", icon: Search, count: result.keptErrorEvents.length || undefined },
    ...(summary.environment.length > 0 ? [{ id: "ambiente" as const, label: "Ambiente", icon: Server }] : []),
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted">
        <span><strong className="tabular-nums text-foreground">{summary.totalEvents.toLocaleString("pt-BR")}</strong> eventos</span>
        {summary.firstEpochMs !== null && summary.lastEpochMs !== null && (
          <span>{formatLogTime(summary.firstEpochMs)} → {formatLogTime(summary.lastEpochMs)}</span>
        )}
        {LEVEL_ORDER.filter((l) => counts[l] > 0 && l !== "ERROR" && l !== "WARN" && l !== "FATAL").map((l) => (
          <span key={l}><strong className={cn("tabular-nums", LEVEL_STYLE[l])}>{counts[l].toLocaleString("pt-BR")}</strong> {l}</span>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 @4xl/main:grid-cols-4">
        <Kpi label="Erros" value={errorTotal} hint="Ver no explorador" icon={Bug} tone="danger" series={summary.timeline.map((b) => b.errors)} onClick={() => openExplorer("erros")} />
        <Kpi label="Avisos" value={counts.WARN} hint="Ver no explorador" icon={TriangleAlert} tone="warning" series={summary.timeline.map((b) => b.warns)} onClick={() => openExplorer("avisos")} />
        <Kpi label="Reinícios" value={restartCount} hint={summary.availability.crashLoop ? "Possível crash loop" : "Ver disponibilidade"} icon={Power} tone="accent" onClick={() => openOverview()} />
        <Kpi label="Problemas Conhecidos" value={findings.length + documented.length} hint="Ver causas e soluções" icon={AlertTriangle} tone="warning" onClick={() => openOverview()} />
      </div>
      {result.truncatedEvents && (
        <p className="text-xs text-muted">
          O arquivo tem muitos erros/avisos: o detalhe (stack trace) guarda as primeiras e as últimas ocorrências de cada
          padrão. As contagens, o histograma e os problemas detectados consideram o arquivo inteiro.
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Tabs label="Seções da análise do log" items={tabs} value={tab} onChange={setTab} />
        {tab === "geral" && <ExpandAllToggle open={expand.open} onChange={(open) => setExpand((e) => ({ open, nonce: e.nonce + 1 }))} />}
      </div>

      <div key={tab} className="space-y-4 animate-fade-in">
        {tab === "geral" && (
          <OverviewSummary
            result={result}
            onExpand={() => setExpand((e) => ({ open: true, nonce: e.nonce + 1 }))}
            onExplore={(term, mode) => {
              setPreset((p) => ({ mode, term, nonce: (p?.nonce ?? 0) + 1 }));
              setTab("explorador");
            }}
          />
        )}
        {tab === "geral" && (
          <CollapsibleGroup key={expand.nonce} open={expand.open}>
            <AvailabilityCard result={result} />
            <FindingsCard
              findings={findings}
              solutions={solutions}
              documented={documented}
              onOpen={(term, level) => {
                setPreset((p) => ({ mode: level === "WARN" ? "avisos" : "erros", term, nonce: (p?.nonce ?? 0) + 1 }));
                setTab("explorador");
              }}
            />
            <SimilarCasesCard result={similarCases} />
            <UnclassifiedCard
              groups={summary.errorGroups}
              exclude={documentedKeys}
              onOpen={(term) => {
                setPreset((p) => ({ mode: "erros", term, nonce: (p?.nonce ?? 0) + 1 }));
                setTab("explorador");
              }}
            />
            <SlowOperationsCard operations={result.slowOperations} attention={result.slowAttention ?? []} solution={solutions.get(SLOW_SOLUTION_ID)} />
          </CollapsibleGroup>
        )}
        {tab === "explorador" && <EventsExplorer result={result} focus={focus} preset={preset} file={file} onRequestFile={onRequestFile} />}
        {tab === "ambiente" && <EnvironmentCard environment={summary.environment} />}
      </div>
    </div>
  );
}
