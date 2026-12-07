"use client";

import { useMemo, useState } from "react";
import { ArrowRight, CircleAlert, ClipboardList, FileText, History, Info, ListChecks, OctagonAlert, Paperclip, Search, TriangleAlert } from "lucide-react";
import { Panel } from "@/components/ui/panel";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { CopyButton } from "@/components/ui/copy-button";
import { cn } from "@/lib/utils";
import type { RequestReport } from "../request";
import { RequestLogPanel } from "./request-log-panel";

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";

const STATUS: Record<string, { label: string; cls: string }> = {
  OPEN: { label: "Aberta", cls: "bg-accent/12 text-accent" },
  FINALIZED: { label: "Finalizada", cls: "bg-success/12 text-success" },
  CANCELED: { label: "Cancelada", cls: "bg-surface-2 text-muted" },
};
const SLA: Record<string, { label: string; cls: string }> = {
  ON_TIME: { label: "No prazo", cls: "text-success" },
  WARNING: { label: "Em alerta", cls: "text-warning" },
  EXPIRED: { label: "Vencido", cls: "text-danger" },
};
const TASK_STATUS: Record<string, string> = { NOT_COMPLETED: "Pendente", COMPLETED: "Concluída", TRANSFERRED: "Transferida", CANCELED: "Cancelada" };
const HINT_ICON = { alta: OctagonAlert, media: TriangleAlert, baixa: Info } as const;
const HINT_TONE = { alta: "text-danger", media: "text-warning", baixa: "text-muted" } as const;

/** Resumo em Markdown da solicitação, para colar no atendimento. */
function summaryMarkdown(r: RequestReport): string {
  const L = [`# Solicitação ${r.id} · ${r.processDescription ?? r.processId ?? ""}`];
  L.push(`- Processo: ${r.processId ?? "—"} (versão ${r.processVersion ?? "—"})`);
  L.push(`- Situação: ${STATUS[r.status ?? ""]?.label ?? r.status ?? "—"} · SLA: ${SLA[r.slaStatus ?? ""]?.label ?? r.slaStatus ?? "—"}`);
  L.push(`- Solicitante: ${r.requester?.name ?? r.requester?.code ?? "—"} · início ${when(r.startDate)}`);
  if (r.currentStates.length) L.push(`- Atividade atual: ${r.currentStates.map((s) => `${s.name} (${s.bpmnType})`).join(", ")}`);
  const pending = r.tasks.filter((t) => t.status === "NOT_COMPLETED");
  if (pending.length) L.push(`- Tarefas pendentes: ${pending.map((t) => `${t.state?.name ?? "?"} com ${t.assignee?.name ?? t.assignee?.code ?? "sem responsável"}`).join("; ")}`);
  if (r.hints.length) {
    L.push("\n## Pontos de atenção");
    for (const h of r.hints) L.push(`- ${h.text}`);
  }
  L.push("\n## Histórico");
  for (const h of r.history) {
    L.push(
      h.type === "MOVEMENT"
        ? `- ${when(h.date)} · ${h.user?.name ?? "?"}: ${h.from?.name ?? "?"} → ${h.to?.name ?? "?"}${h.byManager ? " (gestor)" : ""}`
        : `- ${when(h.date)} · ${h.user?.name ?? "?"}: ${h.text ?? ""}`,
    );
  }
  return L.join("\n");
}

export function RequestView({ report, partial, durationMs, onOpenRequest }: { report: RequestReport; partial: string[]; durationMs: number; onOpenRequest: (n: number) => void }) {
  const [filter, setFilter] = useState("");
  const [onlyFilled, setOnlyFilled] = useState(true);
  const q = filter.trim().toLowerCase();
  const fields = useMemo(
    () =>
      report.fields.filter((f) => (!onlyFilled || f.value !== "" || q) && (!q || f.name.toLowerCase().includes(q) || f.value.toLowerCase().includes(q))),
    [report.fields, q, onlyFilled],
  );
  const filled = report.fields.filter((f) => f.value !== "").length;
  const st = STATUS[report.status ?? ""];
  const sla = SLA[report.slaStatus ?? ""];

  return (
    <div className="space-y-4 animate-fade-in">
      <section className="space-y-3 rounded-xl bg-surface p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm text-muted">#{report.id}</span>
          {st && <span className={cn("rounded-md px-2 py-0.5 text-xs font-medium", st.cls)}>{st.label}</span>}
          {sla && <span className={cn("text-xs font-medium", sla.cls)}>{sla.label}</span>}
          <span className="ml-auto flex items-center gap-1 text-xs text-muted">
            consultado em {durationMs} ms
            <CopyButton text={summaryMarkdown(report)} label="Copiar resumo" />
          </span>
        </div>
        <h2 className="text-lg font-semibold tracking-tight">{report.processDescription ?? report.processId}</h2>
        <dl className="grid gap-x-8 gap-y-1 text-sm @2xl/main:grid-cols-4">
          <div><dt className="text-xs text-muted">Processo</dt><dd className="font-mono text-xs">{report.processId} · v{report.processVersion}</dd></div>
          <div><dt className="text-xs text-muted">Solicitante</dt><dd>{report.requester?.name ?? report.requester?.code ?? "—"}</dd></div>
          <div><dt className="text-xs text-muted">Início</dt><dd>{when(report.startDate)}</dd></div>
          <div><dt className="text-xs text-muted">{report.endDate ? "Fim" : "Prazo"}</dt><dd>{when(report.endDate ?? report.deadlineDate)}</dd></div>
        </dl>
        {report.parentRequestId && (
          <button type="button" onClick={() => onOpenRequest(report.parentRequestId!)} className="inline-flex items-center gap-1 text-xs text-accent hover:underline">
            Abrir a solicitação pai #{report.parentRequestId}
            <ArrowRight className="size-3" aria-hidden />
          </button>
        )}
      </section>

      {(report.hints.length > 0 || partial.length > 0) && (
        <Panel title="Pontos de atenção" icon={CircleAlert}>
          <ul className="space-y-2">
            {report.hints.map((h, i) => {
              const Icon = HINT_ICON[h.severity];
              return (
                <li key={i} className="flex gap-2.5 text-sm">
                  <Icon className={cn("mt-0.5 size-4 shrink-0", HINT_TONE[h.severity])} aria-hidden />
                  {h.text}
                </li>
              );
            })}
            {partial.map((p) => (
              <li key={p} className="flex gap-2.5 text-sm text-muted">
                <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
                Não foi possível ler {p}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <div className="grid gap-4 @4xl/main:grid-cols-2">
        <CollapsiblePanel title={`Tarefas (${report.tasks.length})`} icon={ListChecks} defaultOpen={report.tasks.length <= 5}>
          {report.tasks.length === 0 ? (
            <p className="text-sm text-muted">Nenhuma tarefa retornada.</p>
          ) : (
            <ul className="space-y-1">
              {report.tasks.map((t, i) => (
                <li key={i} className={cn("flex items-center gap-3 rounded-lg px-3 py-2 text-sm", t.status === "NOT_COMPLETED" ? "bg-accent/8" : "odd:bg-surface-2/50")}>
                  <span className="w-8 shrink-0 font-mono text-xs text-muted">{t.movementSequence}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{t.state?.name ?? "—"}</span>
                    <span className="block truncate text-xs text-muted">
                      {t.assignee?.name ?? t.assignee?.code ?? "sem responsável"} · {when(t.startDate)}
                    </span>
                  </span>
                  <span className={cn("shrink-0 text-xs", t.status === "NOT_COMPLETED" ? "font-medium text-accent" : "text-muted")}>{TASK_STATUS[t.status ?? ""] ?? t.status}</span>
                </li>
              ))}
            </ul>
          )}
        </CollapsiblePanel>

        <CollapsiblePanel title={`Histórico (${report.history.length})`} icon={History} defaultOpen={report.history.length <= 5}>
          {report.history.length === 0 ? (
            <p className="text-sm text-muted">Sem histórico.</p>
          ) : (
            <ol className="space-y-3">
              {report.history.map((h, i) => (
                <li key={i} className="flex gap-3 text-sm">
                  <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", h.type === "MOVEMENT" ? "bg-accent" : "bg-muted/60")} aria-hidden />
                  <span className="min-w-0">
                    {h.type === "MOVEMENT" ? (
                      <span className="block">
                        <span className="font-medium">{h.from?.name ?? "?"}</span>
                        <ArrowRight className="mx-1 inline size-3 text-muted" aria-hidden />
                        <span className="font-medium">{h.to?.name ?? "?"}</span>
                        {h.byManager && <span className="ml-1.5 text-xs text-warning">pelo gestor</span>}
                      </span>
                    ) : (
                      <span className="block">{h.text}</span>
                    )}
                    <span className="block text-xs text-muted">
                      {h.user?.name ?? h.user?.code ?? "?"} · {when(h.date)}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </CollapsiblePanel>
      </div>

      <RequestLogPanel key={report.id} report={report} />

      <Panel
        title={`Formulário (${report.fields.length} campos, ${filled} preenchidos)`}
        icon={FileText}
        aside={
          report.fields.length > 0 ? (
            <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5 text-xs text-muted">
              <input type="checkbox" checked={onlyFilled} onChange={(e) => setOnlyFilled(e.target.checked)} className="accent-[var(--primary)]" />
              Só preenchidos
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted" aria-hidden />
              <input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Filtrar campos…"
                aria-label="Filtrar campos do formulário"
                className="h-8 w-52 rounded-lg bg-surface pr-2 pl-8 text-xs ring-1 ring-border focus:ring-2 focus:ring-accent focus:outline-none"
              />
            </div>
            </div>
          ) : undefined
        }
      >
        {report.fields.length === 0 && report.childTables.length === 0 ? (
          <p className="text-sm text-muted">A API não retornou campos de formulário para esta solicitação.</p>
        ) : (
          <>
            <ul className="grid gap-x-6 @3xl/main:grid-cols-2">
              {fields.map((f) => (
                <li key={f.name} className="group flex items-center gap-3 border-b border-border/50 py-1.5 text-sm">
                  <code className="w-48 shrink-0 truncate font-mono text-xs text-muted" title={f.name}>{f.name}</code>
                  <span className={cn("min-w-0 flex-1 truncate", !f.value && "text-muted/60")} title={f.value}>{f.value || "vazio"}</span>
                  <CopyButton text={f.value} label={`Copiar ${f.name}`} iconOnly className="opacity-0 group-hover:opacity-100" />
                </li>
              ))}
            </ul>
            {report.childTables.map((t) => (
              <div key={t.name} className="space-y-1.5 pt-2">
                <p className="text-xs font-medium text-muted">{t.name} ({t.rows.length} linhas)</p>
                <div className="overflow-x-auto rounded-lg bg-surface-2/50">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-muted">
                        <th className="px-3 py-2 font-medium">#</th>
                        {t.columns.map((c) => <th key={c} className="px-3 py-2 font-mono font-medium">{c}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {t.rows.map((row) => (
                        <tr key={row.index} className="odd:bg-surface/60">
                          <td className="px-3 py-1.5 font-mono text-muted">{row.index}</td>
                          {t.columns.map((c) => <td key={c} className="px-3 py-1.5">{row.values[c] ?? ""}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </>
        )}
      </Panel>

      <Panel title={`Anexos (${report.attachments.length})`} icon={Paperclip}>
        {report.attachments.length === 0 ? (
          <p className="text-sm text-muted">Sem anexos.</p>
        ) : (
          <ul className="space-y-1">
            {report.attachments.map((a, i) => (
              <li key={i} className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm odd:bg-surface-2/50">
                <ClipboardList className="size-4 shrink-0 text-muted" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{a.name}</span>
                <span className="shrink-0 text-xs text-muted">
                  doc {a.documentId} · {a.user?.name ?? "?"} · {when(a.date)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
