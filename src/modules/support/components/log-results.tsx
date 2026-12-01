"use client";

import { useState } from "react";
import { Gauge, LayoutDashboard, Search, Server } from "lucide-react";
import { Panel } from "@/components/ui/panel";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import type { AnalysisResult } from "../stream-reader";
import type { LogLevel } from "../log-parser";
import { SLOW_SOLUTION_ID } from "../solutions-types";
import { formatBytes, formatLogTime } from "../format";
import { useSolutions } from "./solution-link";
import { AvailabilityCard } from "./log/availability-card";
import { EventsExplorer, type FocusRequest } from "./log/events-explorer";
import { FindingsCard } from "./log/findings-card";
import { LEVEL_STYLE } from "./log/log-styles";
import { SlowOperationsCard } from "./log/slow-operations-card";

const LEVEL_ORDER: LogLevel[] = ["ERROR", "WARN", "INFO", "DEBUG", "TRACE", "FATAL"];

type Tab = "geral" | "explorador" | "ambiente";

/**
 * Resultado da análise de um server.log em abas: visão geral (o que exige atenção), explorador de
 * eventos (histograma, agrupamento, filtros e detalhe) e ambiente. `focus` abre um evento por linha
 * (usado pelas citações da IA).
 */
export function LogResults({ result, focus = null }: { result: AnalysisResult; focus?: FocusRequest }) {
  const { summary, findings } = result;
  const counts = summary.counts;
  const solutions = useSolutions({
    issueIds: findings.map((f) => f.issue.id),
    hasSlow: result.slowOperations.length > 0,
  });

  const [tab, setTab] = useState<Tab>("geral");
  const [seenNonce, setSeenNonce] = useState(0);
  // Pedido de foco externo: leva para o explorador (padrão "ajustar estado durante a renderização").
  if (focus && focus.nonce !== seenNonce) {
    setSeenNonce(focus.nonce);
    setTab("explorador");
  }

  const tabs: TabItem<Tab>[] = [
    { id: "geral", label: "Visão geral", icon: LayoutDashboard, count: findings.length + result.slowOperations.length || undefined },
    { id: "explorador", label: "Explorador", icon: Search, count: result.keptErrorEvents.length || undefined },
    ...(summary.environment.length > 0 ? [{ id: "ambiente" as const, label: "Ambiente", icon: Server }] : []),
  ];

  return (
    <div className="space-y-4">
      <Panel title={`Resumo — ${result.fileName}`} icon={Gauge}>
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <span className="text-muted">{formatBytes(result.fileSize)}</span>
          <span><strong className="tabular-nums">{summary.totalEvents.toLocaleString("pt-BR")}</strong> eventos</span>
          {summary.firstEpochMs !== null && summary.lastEpochMs !== null && (
            <span className="text-muted">
              {formatLogTime(summary.firstEpochMs)} → {formatLogTime(summary.lastEpochMs)}
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {LEVEL_ORDER.filter((l) => counts[l] > 0).map((l) => (
            <span key={l} className="rounded-md border border-border bg-surface-2 px-2.5 py-1 text-xs">
              <strong className={cn("tabular-nums", LEVEL_STYLE[l])}>{counts[l].toLocaleString("pt-BR")}</strong>{" "}
              <span className="text-muted">{l}</span>
            </span>
          ))}
        </div>
        {result.truncatedEvents && (
          <p className="text-xs text-muted">
            O arquivo tem muitos erros/avisos; o detalhe exibido foi limitado aos primeiros, mas as contagens e os
            problemas detectados consideram o arquivo inteiro.
          </p>
        )}
      </Panel>

      <Tabs label="Seções da análise do log" items={tabs} value={tab} onChange={setTab} />

      <div key={tab} className="space-y-4 animate-fade-in">
        {tab === "geral" && (
          <>
            <AvailabilityCard result={result} />
            <FindingsCard findings={findings} solutions={solutions} />
            <SlowOperationsCard operations={result.slowOperations} solution={solutions.get(SLOW_SOLUTION_ID)} />
          </>
        )}
        {tab === "explorador" && <EventsExplorer result={result} focus={focus} />}
        {tab === "ambiente" && (
          <Panel title="Ambiente (detectado no BootStrap)" icon={Server}>
            <dl className="grid gap-x-6 gap-y-1.5 text-sm @xl/main:grid-cols-2">
              {summary.environment.map((e) => (
                <div key={e.key} className="flex gap-2">
                  <dt className="shrink-0 text-muted">{e.label}:</dt>
                  <dd className="min-w-0 truncate font-mono text-xs" title={e.value}>{e.value}</dd>
                </div>
              ))}
            </dl>
          </Panel>
        )}
      </div>
    </div>
  );
}
