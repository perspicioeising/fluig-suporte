"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { Check, Copy, FileText, RefreshCw } from "lucide-react";
import { Panel } from "@/components/ui/panel";
import { cn } from "@/lib/utils";
import { refreshMonitoring } from "../actions";
import { buildMonitoringSummary, type MonitoringSnapshot } from "../analysis";
import { ArtifactsPanel } from "./artifacts-panel";
import { AlertsPanel, GaugeGrid, KpiGrid, PoolsPanel, ServerPanel, StatusBanner } from "./monitoring-parts";

type Environment = { id: string; name: string };

type View = {
  envId: string;
  snapshot: MonitoringSnapshot | null;
  error: string | null;
};

const AUTO_OPTIONS = [
  { label: "Manual", seconds: 0 },
  { label: "A cada 30 s", seconds: 30 },
  { label: "A cada 1 min", seconds: 60 },
  { label: "A cada 5 min", seconds: 300 },
];

const field = "rounded-md border border-border bg-surface-2 px-3 py-2 text-sm";

/**
 * Painel de monitoramento: coleta o relatório do ambiente escolhido (somente leitura), mostra
 * a situação geral, indicadores, medidores, alertas, pools e artefatos. Atualização manual ou
 * automática; em falha, mantém o último resultado visível junto do erro.
 */
export function MonitoringDashboard({ environments }: { environments: Environment[] }) {
  const firstId = environments[0]?.id ?? "";
  const [envId, setEnvId] = useState(firstId);
  const [view, setView] = useState<View>({ envId: "", snapshot: null, error: null });
  const [auto, setAuto] = useState(0);
  const [pending, startTransition] = useTransition();

  const load = useCallback((id: string) => {
    if (!id) return;
    startTransition(async () => {
      const res = await refreshMonitoring(id);
      setView((prev) =>
        res.ok
          ? { envId: id, snapshot: res.snapshot, error: null }
          : { envId: id, snapshot: prev.envId === id ? prev.snapshot : null, error: res.error },
      );
    });
  }, []);

  // Primeira coleta ao abrir a tela.
  useEffect(() => {
    load(firstId);
  }, [load, firstId]);

  // Atualização automática.
  useEffect(() => {
    if (!auto || !envId) return;
    const timer = setInterval(() => load(envId), auto * 1000);
    return () => clearInterval(timer);
  }, [auto, envId, load]);

  const envName = environments.find((e) => e.id === envId)?.name ?? "";
  const snapshot = view.envId === envId ? view.snapshot : null;
  const error = view.envId === envId ? view.error : null;

  return (
    <div className="space-y-4">
      {/* Barra de controle */}
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-surface p-4 shadow-sm shadow-black/5">
        <div className="space-y-1">
          <label htmlFor="mon-env" className="block text-xs font-medium text-muted">Ambiente</label>
          <select
            id="mon-env"
            value={envId}
            onChange={(e) => {
              setEnvId(e.target.value);
              load(e.target.value);
            }}
            className={cn(field, "min-w-48")}
          >
            {environments.map((e) => (
              <option key={e.id} value={e.id}>{e.name}</option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label htmlFor="mon-auto" className="block text-xs font-medium text-muted">Atualização</label>
          <select id="mon-auto" value={auto} onChange={(e) => setAuto(Number(e.target.value))} className={field}>
            {AUTO_OPTIONS.map((o) => (
              <option key={o.seconds} value={o.seconds}>{o.label}</option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => load(envId)}
          disabled={pending || !envId}
          className="inline-flex items-center gap-2 rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-foreground hover:opacity-90 disabled:opacity-60"
        >
          <RefreshCw className={cn("size-4", pending && "animate-spin motion-reduce:animate-none")} aria-hidden />
          {pending ? "Coletando..." : "Atualizar"}
        </button>

        {snapshot && (
          <p className="ml-auto text-xs text-muted" aria-live="polite">
            Coletado às {new Date(snapshot.collectedAt).toLocaleTimeString("pt-BR")}
          </p>
        )}
      </div>

      {error && (
        <p role="alert" className="rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm text-danger">
          {error}
        </p>
      )}

      {!snapshot && !error && (
        <p role="status" className="rounded-xl border border-dashed border-border bg-surface p-6 text-sm text-muted">
          {pending ? "Coletando o relatório do ambiente..." : "Escolha um ambiente e clique em Atualizar."}
        </p>
      )}

      {snapshot && (
        <div className={cn("space-y-4 transition-opacity", pending && "opacity-70")}>
          <StatusBanner snapshot={snapshot} />
          <KpiGrid snapshot={snapshot} />
          <AlertsPanel alerts={snapshot.alerts} />
          <GaugeGrid gauges={snapshot.gauges} />
          <PoolsPanel pools={snapshot.pools} statsOff={snapshot.poolStatsOff} />
          <ServerPanel snapshot={snapshot} />
          <ArtifactsPanel artifacts={snapshot.artifacts} />
          <SummaryCard markdown={buildMonitoringSummary(snapshot, envName)} />
        </div>
      )}
    </div>
  );
}

/** Resumo em Markdown para colar no atendimento (mesmo padrão do relatório da Análise). */
function SummaryCard({ markdown }: { markdown: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Sem permissão de clipboard: o texto continua selecionável na caixa abaixo.
    }
  }

  return (
    <Panel
      title="Resumo para o atendimento"
      icon={FileText}
      aside={
        <button
          type="button"
          onClick={() => void copy()}
          className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm hover:bg-surface-2"
        >
          {copied ? <Check className="size-4 text-success" aria-hidden /> : <Copy className="size-4" aria-hidden />}
          {copied ? "Copiado" : "Copiar"}
        </button>
      }
    >
      <textarea
        readOnly
        value={markdown}
        rows={10}
        onFocus={(e) => e.currentTarget.select()}
        aria-label="Resumo do monitoramento"
        className="w-full resize-y rounded-md border border-border bg-surface-2 p-3 font-mono text-xs"
      />
    </Panel>
  );
}
