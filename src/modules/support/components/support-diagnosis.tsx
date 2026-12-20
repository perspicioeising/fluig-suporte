"use client";

import { useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Copy, FileText, GitMerge, ScrollText, Settings2, type LucideIcon } from "lucide-react";
import { Markdown } from "@/modules/assistant/components/markdown";
import { cn } from "@/lib/utils";
import type { AnalysisResult } from "../stream-reader";
import type { ParsedConfig } from "../config-parser";
import { validateConfigSet, type ConfigIssue } from "../config-validation";
import { correlate } from "../correlation";
import { hasEvidence } from "../evidence";
import { buildReport, splitReportSections } from "../report";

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

      {evidenceReady && <ReportCard markdown={buildReport({ pkg, diagnosisMarkdown: null, diagnosisSources: [] })} />}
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

const FOOTER_RE = /\n*---\n_([^_]+)_\s*$/;

/**
 * Relatório técnico em seções recolhíveis (com atalhos no topo), alternável para o Markdown cru,
 * e botão de copiar o relatório inteiro.
 */
function ReportCard({ markdown }: { markdown: string }) {
  const [copied, setCopied] = useState(false);
  const [raw, setRaw] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const sections = useMemo(() => splitReportSections(markdown), [markdown]);
  const header = sections[0]?.title === "" ? sections[0] : null;
  const body = header ? sections.slice(1) : sections;
  const footer = FOOTER_RE.exec(markdown)?.[1] ?? null;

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
    <section className="rounded-xl bg-surface p-5 shadow-[var(--elevation-panel)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <span className="grid size-7 place-items-center rounded-lg bg-accent/12 text-accent">
              <FileText className="size-4" aria-hidden />
            </span>
            Relatório técnico
          </h2>
          <p className="mt-1 text-xs text-muted">
            Pronto para colar no atendimento: ambiente, achados do log, configurações e correlações. Sem log bruto nem
            credenciais.
          </p>
        </div>
        <div className="flex items-center gap-2">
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
                className={cn("rounded px-2.5 py-1 transition-colors", raw === o.id ? "bg-surface font-medium shadow-sm" : "text-muted hover:text-foreground")}
              >
                {o.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void copy()}
            className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground transition active:scale-[0.98] hover:opacity-90"
          >
            {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
            {copied ? "Copiado" : "Copiar relatório"}
          </button>
        </div>
      </div>

      {raw ? (
        <textarea
          ref={textareaRef}
          readOnly
          value={markdown}
          rows={20}
          onFocus={(e) => e.currentTarget.select()}
          aria-label="Relatório técnico em Markdown"
          className="mt-4 w-full resize-y rounded-lg bg-surface-2 p-3 font-mono text-xs"
        />
      ) : (
        <>
          {body.length > 1 && (
            <nav aria-label="Seções do relatório" className="mt-4 flex flex-wrap gap-1.5">
              {body.map((s, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    // Abre a seção (se estiver recolhida) e rola até ela; o onToggle sincroniza o estado.
                    const el = document.getElementById(`relatorio-${i}`) as HTMLDetailsElement | null;
                    if (!el) return;
                    el.open = true;
                    el.scrollIntoView({ behavior: "smooth", block: "start" });
                  }}
                  className="rounded-full border border-border px-2.5 py-1 text-xs text-muted transition-colors hover:border-accent/50 hover:text-foreground"
                >
                  {s.title}
                </button>
              ))}
            </nav>
          )}
          {header?.body && (
            <div className="mt-3 text-xs text-muted">
              <Markdown text={header.body.replace(/^# .*\n?/, "")} />
            </div>
          )}
          <div className="mt-3 space-y-2">
            {body.map((s, i) => (
              <ReportSection key={i} id={`relatorio-${i}`} title={s.title} body={s.body.replace(FOOTER_RE, "")} defaultOpen={i === 0} />
            ))}
          </div>
          {footer && <p className="mt-3 text-xs text-muted italic">{footer}</p>}
        </>
      )}
    </section>
  );
}

function ReportSection({ id, title, body, defaultOpen }: { id: string; title: string; body: string; defaultOpen: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <details id={id} open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="group scroll-mt-4 rounded-lg bg-surface-2/50">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-semibold [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown className={cn("size-4 text-muted transition-transform", open && "rotate-180")} aria-hidden />
      </summary>
      <div className="px-4 pb-4 text-sm">
        <Markdown text={body} />
      </div>
    </details>
  );
}
