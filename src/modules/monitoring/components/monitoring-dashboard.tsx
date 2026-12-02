"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { Boxes, ChartLine, Check, Copy, Database, Download, FileText, Gauge, KeyRound, LayoutDashboard, RefreshCw, Server, Timer } from "lucide-react";
import { buildCustomerReport } from "../customer-report";
import { projectDiskFull, type DiskProjection } from "../trend";
import { Markdown } from "@/modules/assistant/components/markdown";
import { Panel } from "@/components/ui/panel";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { refreshMonitoring } from "../actions";
import { buildMonitoringSummary, type MonitoringSnapshot } from "../analysis";
import { ArtifactsPanel } from "./artifacts-panel";
import { ServicesPanel } from "./services-panel";
import { TrendPanel } from "./trend-panel";
import { TimelinePanel } from "./timeline-panel";
import { ScheduleSelect } from "./schedule-select";
import { ghostField, ghostSelect } from "./field-styles";
import type { TrendResult } from "../history";
import {
  AttentionPanel,
  DatabasePanel,
  GaugeGrid,
  HealthPill,
  KpiGrid,
  LicensesPanel,
  MonitoringSkeleton,
  PoolsPanel,
  ServerInfoPanel,
  StatusBanner,
  type Series,
} from "./monitoring-parts";

import type { MonitoringTab } from "../tabs";

type Environment = { id: string; name: string };

type View = { envId: string; snapshot: MonitoringSnapshot | null; error: string | null };

/** Uma coleta resumida, guardada na sessão da tela para desenhar sparklines e a variação. */
type Point = { users: number | null; oldGen: number | null; threads: number | null; health: number | null };
const MAX_POINTS = 30;

const AUTO_OPTIONS = [
  { label: "Tela: manual", seconds: 0 },
  { label: "Tela: a cada 30 s", seconds: 30 },
  { label: "Tela: a cada 1 min", seconds: 60 },
  { label: "Tela: a cada 5 min", seconds: 300 },
];



function toPoint(s: MonitoringSnapshot): Point {
  const heap = s.gauges.find((g) => g.id === "old-gen") ?? s.gauges.find((g) => g.id === "heap");
  return {
    users: s.connectedUsers,
    oldGen: heap ? Math.round(heap.pct) : null,
    threads: s.threads.count,
    health: s.health ? s.health.durationMs : null,
  };
}

const pick = (points: Point[], key: keyof Point) => points.flatMap((p) => (p[key] === null ? [] : [p[key] as number]));

/**
 * Mantém ?aba= na URL (sem recarregar), para o link da tela poder ser compartilhado. O ambiente
 * fica no seletor do cabeçalho; ?env= só é mantido quando o link já veio com ele.
 */
function syncUrl(env: string, tab: MonitoringTab) {
  const url = new URL(window.location.href);
  if (url.searchParams.has("env")) url.searchParams.set("env", env);
  url.searchParams.set("aba", tab);
  window.history.replaceState(null, "", url);
}

/**
 * Visão única do ambiente: situação geral, KPIs com histórico, alertas por severidade, recursos,
 * banco e pools, licenças, artefatos e resumo para o atendimento. Atualização manual ou automática;
 * em falha, mantém o último resultado visível junto do erro.
 */
export function MonitoringDashboard({
  environments,
  initialEnvId,
  initialTab,
  overview,
}: {
  environments: Environment[];
  initialEnvId: string;
  initialTab: MonitoringTab;
  /** Tabela de todos os ambientes (aba "Todos os ambientes"), montada no servidor. */
  overview?: React.ReactNode;
}) {
  // O ambiente vem do seletor do cabeçalho; trocar remonta este painel (key na página).
  const envId = initialEnvId;
  const [tab, setTab] = useState<MonitoringTab>(initialTab);
  const [view, setView] = useState<View>({ envId: "", snapshot: null, error: null });
  const [history, setHistory] = useState<{ envId: string; points: Point[] }>({ envId: "", points: [] });
  const [trend, setTrend] = useState<{ envId: string; data: TrendResult | null }>({ envId: "", data: null });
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
      if (res.ok) {
        setTrend({ envId: id, data: res.trend ?? null });
        setHistory((prev) => ({
          envId: id,
          points: [...(prev.envId === id ? prev.points : []), toPoint(res.snapshot)].slice(-MAX_POINTS),
        }));
      }
    });
  }, []);

  // Primeira coleta ao abrir a tela.
  useEffect(() => {
    load(initialEnvId);
  }, [load, initialEnvId]);

  // Atualização automática.
  useEffect(() => {
    if (!auto || !envId) return;
    const timer = setInterval(() => load(envId), auto * 1000);
    return () => clearInterval(timer);
  }, [auto, envId, load]);

  const envName = environments.find((e) => e.id === envId)?.name ?? "";
  const snapshot = view.envId === envId ? view.snapshot : null;
  const error = view.envId === envId ? view.error : null;

  const series: Series = useMemo(() => {
    const points = history.envId === envId ? history.points : [];
    return {
      users: pick(points, "users"),
      oldGen: pick(points, "oldGen"),
      threads: pick(points, "threads"),
      health: pick(points, "health"),
    };
  }, [history, envId]);

  const totalArtifacts = snapshot
    ? snapshot.artifacts.apps.length + snapshot.artifacts.core.length + snapshot.artifacts.system.length
    : undefined;

  const tabs: TabItem<MonitoringTab>[] = [
    { id: "geral", label: "Visão geral", icon: LayoutDashboard, count: snapshot?.alerts.length || undefined },
    { id: "linha-do-tempo", label: "Linha do tempo", icon: ChartLine },
    { id: "recursos", label: "Recursos", icon: Gauge },
    { id: "banco", label: "Banco e pools", icon: Database },
    { id: "licencas", label: "Licenças", icon: KeyRound },
    { id: "artefatos", label: "Artefatos", icon: Boxes, count: totalArtifacts },
    { id: "resumo", label: "Resumo", icon: FileText },
    { id: "todos", label: "Todos os ambientes", icon: Server, count: environments.length },
  ];

  return (
    <div className="space-y-4">
      {/* Barra de controle */}
      {/* O ambiente vem do seletor do cabeçalho; aqui ficam só a situação da coleta e os controles. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {snapshot && (
          <div className="flex flex-wrap items-center gap-2">
            <HealthPill health={snapshot.health} />
            <p className="text-xs text-muted tabular-nums" aria-live="polite">
              Coletado às {new Date(snapshot.collectedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
              {snapshot.clusterNode && <> · nó {snapshot.clusterNode}</>}
            </p>
          </div>
        )}

        <div className="ml-auto flex flex-wrap items-center gap-0.5">
          <label className={ghostField} title="Atualizar a tela automaticamente (só enquanto ela está aberta)">
            <Timer className="size-3.5" aria-hidden />
            <span className="sr-only">Atualizar a tela</span>
            <select value={auto} onChange={(e) => setAuto(Number(e.target.value))} className={ghostSelect}>
              {AUTO_OPTIONS.map((o) => (
                <option key={o.seconds} value={o.seconds}>{o.label}</option>
              ))}
            </select>
          </label>

          <ScheduleSelect environmentId={envId} />

          <button
            type="button"
            onClick={() => load(envId)}
            disabled={pending || !envId}
            title="Coletar agora"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs text-muted transition-colors hover:bg-surface-2 hover:text-foreground disabled:opacity-60"
          >
            <RefreshCw className={cn("size-3.5", pending && "animate-spin motion-reduce:animate-none")} aria-hidden />
            {pending ? "Coletando…" : "Atualizar"}
          </button>
        </div>
      </div>

      {error && tab !== "todos" && (
        <p role="alert" className="rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm text-danger animate-fade-in">
          {error}
        </p>
      )}

      {!snapshot && !error && tab !== "todos" && <MonitoringSkeleton />}

      {(snapshot || tab === "todos") && (
        <>
          <Tabs
            label="Seções do monitoramento"
            items={tabs}
            value={tab}
            onChange={(next) => {
              setTab(next);
              syncUrl(envId, next);
            }}
          />

          <div key={tab} className={cn("space-y-4 animate-fade-in", pending && tab !== "todos" && "opacity-70 transition-opacity")}>
            {tab === "todos" && overview}
            {snapshot && tab === "geral" && (
              <>
                <StatusBanner snapshot={snapshot} />
                <KpiGrid snapshot={snapshot} series={series} />
                <AttentionPanel alerts={snapshot.alerts} />
                <ServicesPanel services={snapshot.services} error={snapshot.servicesError} />
                {trend.envId === envId && trend.data && (
                  <TrendPanel
                    trend={trend.data}
                    onOpenTimeline={() => {
                      setTab("linha-do-tempo");
                      syncUrl(envId, "linha-do-tempo");
                    }}
                  />
                )}
              </>
            )}
            {snapshot && tab === "linha-do-tempo" && <TimelinePanel trend={trend.envId === envId ? trend.data : null} envName={envName} />}
            {snapshot && tab === "recursos" && (
              <>
                <GaugeGrid gauges={snapshot.gauges} />
                <ServerInfoPanel snapshot={snapshot} />
              </>
            )}
            {snapshot && tab === "banco" && (
              <>
                <DatabasePanel snapshot={snapshot} />
                <PoolsPanel pools={snapshot.pools} statsOff={snapshot.poolStatsOff} />
              </>
            )}
            {snapshot && tab === "licencas" && <LicensesPanel licenses={snapshot.licenses} error={snapshot.licenseError} />}
            {snapshot && tab === "artefatos" && <ArtifactsPanel artifacts={snapshot.artifacts} />}
            {snapshot && tab === "resumo" && (
              <SummaryCard
                snapshot={snapshot}
                envName={envName}
                projection={trend.envId === envId && trend.data?.available ? projectDiskFull(trend.data.points) : null}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}

type Audience = "tecnico" | "cliente";

/**
 * Resumo para colar no atendimento: versão técnica ou em linguagem simples para o cliente, em
 * visão formatada ou Markdown. Também exporta a coleta em JSON (para outras ferramentas ou IA).
 */
function SummaryCard({ snapshot, envName, projection }: { snapshot: MonitoringSnapshot; envName: string; projection: DiskProjection | null }) {
  const [copied, setCopied] = useState(false);
  const [raw, setRaw] = useState(false);
  const [audience, setAudience] = useState<Audience>("tecnico");
  const markdown = audience === "tecnico" ? buildMonitoringSummary(snapshot, envName) : buildCustomerReport(snapshot, envName, projection);

  async function copy() {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Sem permissão de clipboard: o texto continua selecionável no modo Markdown.
    }
  }

  function downloadJson() {
    const blob = new Blob([JSON.stringify({ ambiente: envName, projecaoDisco: projection, coleta: snapshot }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `monitoramento-${envName.replace(/[^\w-]+/g, "_")}-${new Date(snapshot.collectedAt).toISOString().slice(0, 16).replace(/[:T]/g, "")}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const toggle = <T extends string | boolean>(label: string, options: { id: T; label: string }[], value: T, onChange: (v: T) => void) => (
    <div className="inline-flex rounded-lg bg-surface-2 p-0.5 text-xs" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.label}
          type="button"
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn("rounded px-2.5 py-1 transition-colors", value === o.id ? "bg-primary text-primary-foreground" : "text-muted hover:text-foreground")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );

  return (
    <Panel
      title="Resumo para o atendimento"
      icon={FileText}
      aside={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={downloadJson}
            title="Baixa a coleta completa em JSON"
            className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-surface-2 px-3.5 text-sm font-medium text-foreground transition active:scale-[0.98] hover:bg-border/70 disabled:pointer-events-none disabled:opacity-50"
          >
            <Download className="size-4" aria-hidden />
            JSON
          </button>
          <button
            type="button"
            onClick={() => void copy()}
            className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-surface-2 px-3.5 text-sm font-medium text-foreground transition active:scale-[0.98] hover:bg-border/70 disabled:pointer-events-none disabled:opacity-50"
          >
            {copied ? <Check className="size-4 text-success" aria-hidden /> : <Copy className="size-4" aria-hidden />}
            {copied ? "Copiado" : "Copiar"}
          </button>
        </div>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        {toggle<Audience>("Público do resumo", [{ id: "tecnico", label: "Técnico" }, { id: "cliente", label: "Para o cliente" }], audience, setAudience)}
        {toggle<boolean>("Formato do resumo", [{ id: false, label: "Visual" }, { id: true, label: "Markdown" }], raw, setRaw)}
      </div>
      {audience === "cliente" && (
        <p className="text-xs text-muted">Linguagem simples, sem termos técnicos, para clientes sem equipe de TI. Revise antes de enviar.</p>
      )}
      {raw ? (
        <textarea
          readOnly
          value={markdown}
          rows={14}
          onFocus={(e) => e.currentTarget.select()}
          aria-label="Resumo do monitoramento em Markdown"
          className="w-full resize-y rounded-lg bg-surface-2 p-3 font-mono text-xs"
        />
      ) : (
        <div className="rounded-lg bg-surface-2/50 p-4">
          <Markdown text={markdown} />
        </div>
      )}
    </Panel>
  );
}
