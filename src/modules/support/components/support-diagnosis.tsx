"use client";

import { createElement, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Bug,
  Check,
  CircleCheck,
  Clock,
  Copy,
  FileText,
  GitMerge,
  OctagonAlert,
  Power,
  ScrollText,
  Server,
  Settings2,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { Panel } from "@/components/ui/panel";
import { Markdown } from "@/modules/assistant/components/markdown";
import { cn } from "@/lib/utils";
import type { AnalysisResult } from "../stream-reader";
import type { ParsedConfig } from "../config-parser";
import { validateConfigSet, type ConfigIssue } from "../config-validation";
import { correlate } from "../correlation";
import { hasEvidence } from "../evidence";
import { buildReport, reportCards, type ReportCard as ReportCardData } from "../report";

type ConfigAnalyzed = { fileName: string; parsed: ParsedConfig; issues: ConfigIssue[] };

/**
 * Aba Diagnóstico do suporte: placar do que foi analisado, correlações entre log e configurações
 * e o relatório técnico pronto para o atendimento, em seções. A conversa com a IA fica no botão
 * "Perguntar à IA" no topo da tela.
 */
export function SupportDiagnosis({
  logResult,
  configs,
}: {
  logResult: AnalysisResult | null;
  configs: ConfigAnalyzed[];
}) {
  const correlations = useMemo(
    () => (logResult ? correlate(logResult.findings, configs.map((c) => c.parsed), configs.flatMap((c) => c.issues)) : []),
    [logResult, configs],
  );
  const pkg = useMemo(() => ({ logAnalysis: logResult, configs, correlations }), [logResult, configs, correlations]);
  const evidenceReady = hasEvidence(pkg);

  if (!logResult && configs.length === 0) {
    return (
      <p className="rounded-xl bg-surface p-6 text-sm text-muted shadow-sm">
        Analise um <strong>server.log</strong> na aba Logs e/ou valide arquivos de configuração na aba Configurações.
        As correlações e o relatório técnico aparecem aqui.
      </p>
    );
  }

  const findings = logResult?.findings ?? [];
  const configIssues = [...configs.flatMap((c) => c.issues), ...validateConfigSet(configs)];
  const sev = (list: { severity: string }[], s: string) => list.filter((i) => i.severity === s).length;
  const logHigh = sev(findings.map((f) => f.issue), "alta");
  const cfgHigh = sev(configIssues, "alta");
  const cfgMed = sev(configIssues, "media");

  return (
    <div className="space-y-4">
      <div className="grid gap-3 @3xl/main:grid-cols-3">
        <SummaryTile
          icon={ScrollText}
          label="Log"
          value={logResult ? `${findings.length} ${findings.length === 1 ? "problema conhecido" : "problemas conhecidos"}` : "Não analisado"}
          sub={
            logResult
              ? `${logHigh} de gravidade alta · ${logResult.summary.availability.restarts.length} reinício(s) · ${logResult.slowOperations.length} operação(ões) lenta(s)`
              : "Envie o server.log na aba Logs"
          }
          tone={logHigh > 0 ? "danger" : findings.length > 0 ? "warning" : "muted"}
        />
        <SummaryTile
          icon={Settings2}
          label="Configuração"
          value={configs.length > 0 ? `${configIssues.length} ${configIssues.length === 1 ? "achado" : "achados"}` : "Não enviada"}
          sub={configs.length > 0 ? `${cfgHigh} crítico(s) · ${cfgMed} de atenção · ${configs.length} arquivo(s)` : "Envie os arquivos na aba Configurações"}
          tone={cfgHigh > 0 ? "danger" : cfgMed > 0 ? "warning" : "muted"}
        />
        <SummaryTile
          icon={GitMerge}
          label="Correlações log × configuração"
          value={logResult && configs.length > 0 ? `${correlations.length} ${correlations.length === 1 ? "relação" : "relações"}` : "Precisa dos dois"}
          sub={
            logResult && configs.length > 0
              ? correlations.length > 0
                ? "Achados do log explicados pela configuração"
                : "Nenhuma relação automática encontrada"
              : "Analise o log e envie ao menos um arquivo de configuração"
          }
          tone={correlations.length > 0 ? "accent" : "muted"}
        />
      </div>

      {correlations.length > 0 && (
        <section className="rounded-xl bg-surface p-5 shadow-[var(--elevation-panel)]">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <span className="grid size-7 place-items-center rounded-lg bg-accent/12 text-accent">
              <GitMerge className="size-4" aria-hidden />
            </span>
            Correlações log × configuração
          </h2>
          <ul className="space-y-2">
            {correlations.map((c) => (
              <li key={c.logIssueId} className="rounded-lg border-l-4 border-l-accent bg-accent/5 p-3">
                <p className="text-sm font-medium">{c.title}</p>
                <p className="mt-1 text-sm text-muted">{c.detail}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {evidenceReady && (
        <ReportCard
          markdown={buildReport({ pkg, diagnosisMarkdown: null, diagnosisSources: [] })}
          status={
            logHigh > 0 || cfgHigh > 0 || logResult?.summary.availability.crashLoop
              ? "critico"
              : findings.length > 0 || cfgMed > 0 || (logResult?.summary.availability.restarts.length ?? 0) > 0
                ? "atencao"
                : "ok"
          }
        />
      )}
    </div>
  );
}

const TILE_TONE = {
  danger: "bg-danger/12 text-danger",
  warning: "bg-warning/15 text-warning",
  accent: "bg-accent/12 text-accent",
  muted: "bg-surface-2 text-muted",
} as const;

function SummaryTile({ icon: Icon, label, value, sub, tone }: { icon: LucideIcon; label: string; value: string; sub: string; tone: keyof typeof TILE_TONE }) {
  return (
    <div className="flex items-start gap-3 rounded-xl bg-surface p-4 shadow-sm">
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", TILE_TONE[tone])}>
        <Icon className="size-4" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="text-xs text-muted">{label}</p>
        <p className="text-lg font-semibold">{value}</p>
        <p className="text-xs text-muted">{sub}</p>
      </div>
    </div>
  );
}

/** Situação geral da análise, no mesmo padrão do Resumo do monitoramento. */
export type DiagnosisStatus = "ok" | "atencao" | "critico";

const STATUS: Record<DiagnosisStatus, { label: string; icon: LucideIcon; cls: string }> = {
  ok: { label: "Sem pontos graves", icon: CircleCheck, cls: "bg-success/12 text-success" },
  atencao: { label: "Atenção", icon: TriangleAlert, cls: "bg-warning/15 text-warning" },
  critico: { label: "Crítico", icon: OctagonAlert, cls: "bg-danger/15 text-danger" },
};

const ICONS: [RegExp, LucideIcon][] = [
  [/ambiente/i, Server],
  [/reinício|reinicio|disponibilidade/i, Power],
  [/problemas conhecidos/i, AlertTriangle],
  [/erros e avisos/i, Bug],
  [/operações lentas|operacoes lentas/i, Clock],
  [/achados/i, ShieldCheck],
  [/configuração/i, Settings2],
  [/correla/i, GitMerge],
  [/diagnóstico|fontes/i, Sparkles],
  [/log analisado/i, ScrollText],
];
const iconFor = (title: string) => ICONS.find(([re]) => re.test(title))?.[1] ?? FileText;
/** Cartões longos, que leem melhor na largura toda. */
const WIDE = /problemas conhecidos|erros e avisos|operações lentas|achados|correla|diagnóstico/i;

/**
 * Relatório técnico: cabeçalho com a situação e cada seção num cartão (longas na largura toda,
 * curtas em duas colunas), como o Resumo do monitoramento. É o mesmo texto do "Copiar".
 */
function ReportCard({ markdown, status }: { markdown: string; status: DiagnosisStatus }) {
  const [copied, setCopied] = useState(false);
  const [raw, setRaw] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { title, intro, cards, footer } = useMemo(() => reportCards(markdown), [markdown]);
  const st = STATUS[status];
  const StatusIcon = st.icon;

  async function copy() {
    let done = false;
    try {
      await navigator.clipboard.writeText(markdown);
      done = true;
    } catch {
      // Fallback: mostra o Markdown, seleciona e usa execCommand (navegadores sem permissão de clipboard).
      setRaw(true);
      await new Promise((r) => setTimeout(r, 0));
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.select();
        try {
          done = document.execCommand("copy");
        } catch {
          done = false;
        }
      }
    }
    if (done) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  }

  return (
    <Panel
      title="Relatório técnico"
      icon={FileText}
      aside={
        <button
          type="button"
          onClick={() => void copy()}
          className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-surface-2 px-3.5 text-sm font-medium text-foreground transition active:scale-[0.98] hover:bg-border/70"
        >
          {copied ? <Check className="size-4 text-success" aria-hidden /> : <Copy className="size-4" aria-hidden />}
          {copied ? "Copiado" : "Copiar"}
        </button>
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg bg-surface-2 p-0.5 text-xs" role="group" aria-label="Formato do relatório">
          {([
            { id: false, label: "Visual" },
            { id: true, label: "Markdown" },
          ] as const).map((o) => (
            <button
              key={o.label}
              type="button"
              aria-pressed={raw === o.id}
              onClick={() => setRaw(o.id)}
              className={cn("rounded px-2.5 py-1 transition-colors", raw === o.id ? "bg-primary text-primary-foreground" : "text-muted hover:text-foreground")}
            >
              {o.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted">Pronto para colar no atendimento. Sem log bruto nem credenciais.</p>
      </div>

      {raw ? (
        <textarea
          ref={textareaRef}
          readOnly
          value={markdown}
          rows={18}
          onFocus={(e) => e.currentTarget.select()}
          aria-label="Relatório técnico em Markdown"
          className="w-full resize-y rounded-lg bg-surface-2 p-3 font-mono text-xs"
        />
      ) : (
        <div className="space-y-3">
          <div className="rounded-xl bg-surface-2/50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {title && <h3 className="text-base font-semibold">{title}</h3>}
              <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium", st.cls)}>
                <StatusIcon className="size-3.5" aria-hidden />
                {st.label}
              </span>
            </div>
            {intro && (
              <div className="mt-2 text-muted">
                <Markdown text={intro} />
              </div>
            )}
          </div>
          {/* Curtas em duas colunas (mural, sem buracos); longas na largura toda, na ordem do relatório. */}
          {groupCards(cards).map((g, i) =>
            g.wide || g.cards.length === 1 ? (
              <SectionCard key={i} title={g.cards[0].title} body={g.cards[0].body} />
            ) : (
              <div key={i} className="gap-3 @3xl/main:columns-2">
                {g.cards.map((c) => (
                  <SectionCard key={c.title} title={c.title} body={c.body} className="mb-3 break-inside-avoid" />
                ))}
              </div>
            ),
          )}
          {footer && <p className="text-xs text-muted italic">{footer}</p>}
        </div>
      )}
    </Panel>
  );
}

/** Agrupa cartões curtos consecutivos (viram colunas) e isola os longos, mantendo a ordem. */
function groupCards(cards: ReportCardData[]): { wide: boolean; cards: ReportCardData[] }[] {
  const out: { wide: boolean; cards: ReportCardData[] }[] = [];
  for (const c of cards) {
    const wide = WIDE.test(c.title);
    const last = out[out.length - 1];
    if (!wide && last && !last.wide) last.cards.push(c);
    else out.push({ wide, cards: [c] });
  }
  return out;
}

function SectionCard({ title, body, className }: { title: string; body: string; className?: string }) {
  return (
    <section className={cn("rounded-xl border border-border/60 p-4", className)}>
      <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold">
        <span className="grid size-6 place-items-center rounded-md bg-accent/12 text-accent">
          {createElement(iconFor(title), { className: "size-3.5", "aria-hidden": true })}
        </span>
        {title}
      </h4>
      <div className="text-sm [&_li]:my-0.5 [&_ul]:space-y-0.5">
        <Markdown text={body} />
      </div>
    </section>
  );
}
