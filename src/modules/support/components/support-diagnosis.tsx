"use client";

import { useMemo, useRef, useState } from "react";
import { Check, Copy, FileText, GitMerge } from "lucide-react";
import { Panel } from "@/components/ui/panel";
import { Markdown } from "@/modules/assistant/components/markdown";
import { cn } from "@/lib/utils";
import type { AnalysisResult } from "../stream-reader";
import type { ParsedConfig } from "../config-parser";
import type { ConfigIssue } from "../config-validation";
import { correlate } from "../correlation";
import { hasEvidence } from "../evidence";
import { buildReport } from "../report";

type ConfigAnalyzed = { fileName: string; parsed: ParsedConfig; issues: ConfigIssue[] };

/**
 * Aba Diagnóstico do suporte: correlações entre log e configurações e o relatório técnico pronto
 * para o atendimento. A conversa com a IA fica no botão "Perguntar à IA" no topo da tela.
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
      <p className="rounded-xl bg-surface p-6 shadow-sm text-sm text-muted">
        Analise um <strong>server.log</strong> na aba Logs e/ou valide arquivos de configuração na aba Configurações.
        As correlações e o relatório técnico aparecem aqui.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <Panel title="Correlações log × configuração" icon={GitMerge}>
        {correlations.length === 0 ? (
          <p className="text-sm text-muted">
            {logResult && configs.length > 0
              ? "Nenhuma correlação automática entre os achados do log e as configurações enviadas."
              : "Para correlacionar, tenha um log analisado e ao menos um arquivo de configuração enviado."}
          </p>
        ) : (
          <ul className="space-y-2">
            {correlations.map((c) => (
              <li key={c.logIssueId} className="rounded-lg bg-surface-2 p-3">
                <p className="text-sm font-medium">{c.title}</p>
                <p className="mt-1 text-sm text-muted">{c.detail}</p>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {evidenceReady && (
        <ReportCard markdown={buildReport({ pkg, diagnosisMarkdown: null, diagnosisSources: [] })} />
      )}
    </div>
  );
}

/** Relatório técnico: visão formatada por padrão, com alternância para o Markdown cru e botão de copiar. */
function ReportCard({ markdown }: { markdown: string }) {
  const [copied, setCopied] = useState(false);
  const [raw, setRaw] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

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
          className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-surface-2 px-3.5 text-sm font-medium text-foreground transition active:scale-[0.98] hover:bg-border/70 disabled:pointer-events-none disabled:opacity-50"
        >
          {copied ? <Check className="size-4 text-success" aria-hidden /> : <Copy className="size-4" aria-hidden />}
          {copied ? "Copiado" : "Copiar"}
        </button>
      }
    >
      <p className="text-xs text-muted">
        Resumo pronto para colar no atendimento: ambiente, achados do log, configurações e correlações. Sem log bruto
        nem credenciais.
      </p>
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
      {raw ? (
        <textarea
          ref={textareaRef}
          readOnly
          value={markdown}
          rows={16}
          onFocus={(e) => e.currentTarget.select()}
          aria-label="Relatório técnico em Markdown"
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
