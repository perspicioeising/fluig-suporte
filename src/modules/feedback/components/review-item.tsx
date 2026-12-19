"use client";

import { useState, useTransition } from "react";
import { ChevronDown, Download, ExternalLink, LoaderCircle, MessageSquareText, ThumbsDown, ThumbsUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { exportTestCases, reviewFeedback } from "../actions";
import type { FeedbackItem } from "../queries";
import { REASON_LABEL, STATUSES, STATUS_LABEL, SURFACE_LABEL, type FeedbackStatus } from "../schemas";

const STATUS_CLS: Record<FeedbackStatus, string> = {
  novo: "bg-warning/15 text-warning",
  revisado: "bg-accent/12 text-accent",
  virou_teste: "bg-success/12 text-success",
  descartado: "bg-surface-2 text-muted",
};

const dateTime = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

/**
 * Uma avaliação na fila de revisão: resumo na linha e, aberto, pergunta, resposta, fontes,
 * comentário e a revisão (status + anotação). "Virou caso de teste" entra na exportação.
 */
export function ReviewItem({ item }: { item: FeedbackItem }) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<FeedbackStatus>(item.status);
  const [note, setNote] = useState(item.review_note ?? "");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const good = item.rating > 0;

  function save(next: FeedbackStatus) {
    setError(null);
    setSaved(false);
    start(async () => {
      const res = await reviewFeedback(item.id, next, note);
      if (!res.ok) return setError(res.error);
      setStatus(next);
      setSaved(true);
    });
  }

  return (
    <li className="rounded-xl bg-surface shadow-sm">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-start gap-3 px-4 py-3 text-left">
        <span className={cn("mt-0.5 grid size-7 shrink-0 place-items-center rounded-full", good ? "bg-success/12 text-success" : "bg-danger/12 text-danger")}>
          {good ? <ThumbsUp className="size-3.5" aria-label="Boa" /> : <ThumbsDown className="size-3.5" aria-label="Ruim" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            <span className="rounded-md bg-surface-2 px-1.5 py-0.5 font-medium text-foreground">{SURFACE_LABEL[item.surface]}</span>
            {item.reason && <span className="font-medium text-danger">{REASON_LABEL[item.reason]}</span>}
            <span>{item.workspace ?? "cliente não identificado"}</span>
            <span>· {dateTime(item.created_at)}</span>
            {item.comment && (
              <span className="inline-flex items-center gap-1">
                <MessageSquareText className="size-3" aria-hidden /> com comentário
              </span>
            )}
          </span>
          <span className="mt-1 block truncate text-sm font-medium">{item.question || "(sem pergunta registrada)"}</span>
        </span>
        <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium", STATUS_CLS[status])}>{STATUS_LABEL[status]}</span>
        <ChevronDown className={cn("mt-1 size-4 shrink-0 text-muted transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div className="space-y-4 border-t border-border/60 px-4 py-4 animate-fade-in">
          {item.comment && (
            <div className="rounded-lg border border-danger/25 bg-danger/5 p-3 text-sm">
              <p className="mb-1 text-[11px] font-medium tracking-wide text-muted uppercase">Comentário de quem avaliou</p>
              {item.comment}
            </div>
          )}
          <div className="grid gap-3 @4xl/main:grid-cols-2">
            <div className="min-w-0">
              <p className="mb-1 text-[11px] font-medium tracking-wide text-muted uppercase">Pergunta</p>
              <p className="max-h-64 overflow-auto rounded-lg bg-surface-2/60 p-3 text-sm whitespace-pre-wrap">{item.question || "—"}</p>
            </div>
            <div className="min-w-0">
              <p className="mb-1 text-[11px] font-medium tracking-wide text-muted uppercase">Resposta avaliada</p>
              <p className="max-h-64 overflow-auto rounded-lg bg-surface-2/60 p-3 text-sm whitespace-pre-wrap">{item.answer || "—"}</p>
            </div>
          </div>
          {item.sources.length > 0 && (
            <div>
              <p className="mb-1 text-[11px] font-medium tracking-wide text-muted uppercase">Fontes usadas na resposta</p>
              <ul className="space-y-1 text-sm">
                {item.sources.map((s, i) => (
                  <li key={i} className="flex min-w-0 items-center gap-1.5">
                    <span className="text-muted tabular-nums">[{i + 1}]</span>
                    {s.url ? (
                      <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex min-w-0 items-center gap-1 truncate text-accent hover:underline">
                        <span className="truncate">{s.title || s.url}</span>
                        <ExternalLink className="size-3 shrink-0" aria-hidden />
                      </a>
                    ) : (
                      <span className="truncate">{s.title}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="space-y-2 rounded-lg bg-surface-2/40 p-3">
            <p className="text-[11px] font-medium tracking-wide text-muted uppercase">Revisão</p>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value.slice(0, 2000))}
              rows={2}
              placeholder="Causa e o que foi feito (ex.: faltava o artigo X na base; importado). Em caso de teste, a resposta esperada."
              aria-label="Anotação da revisão"
              className="w-full resize-y rounded-lg bg-surface px-3 py-2 text-sm outline-none ring-1 ring-border focus:ring-accent"
            />
            <div className="flex flex-wrap items-center gap-2">
              {STATUSES.filter((s) => s !== "novo").map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={pending}
                  onClick={() => save(s)}
                  className={cn(
                    "inline-flex h-8 items-center rounded-lg px-3 text-xs font-medium transition active:scale-[0.98] disabled:opacity-60",
                    status === s ? "bg-primary text-primary-foreground" : "bg-surface text-foreground ring-1 ring-border hover:bg-surface-2",
                  )}
                >
                  {STATUS_LABEL[s]}
                </button>
              ))}
              {status !== "novo" && (
                <button type="button" disabled={pending} onClick={() => save("novo")} className="h-8 rounded-lg px-2 text-xs text-muted hover:text-foreground">
                  Voltar para revisar
                </button>
              )}
              {pending && <LoaderCircle className="size-4 animate-spin text-muted" aria-label="Salvando" />}
              {saved && !pending && <span role="status" className="text-xs text-success">Salvo</span>}
              {error && <span role="alert" className="text-xs text-danger">{error}</span>}
            </div>
          </div>
        </div>
      )}
    </li>
  );
}

/** Baixa os casos de teste (avaliações marcadas como "virou caso de teste") em CSV. */
export function ExportTestCasesButton() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            const res = await exportTestCases();
            if (!res.ok) return setError(res.error);
            const url = URL.createObjectURL(new Blob([res.csv], { type: "text/csv;charset=utf-8" }));
            const a = document.createElement("a");
            a.href = url;
            a.download = `hubble-casos-de-teste-${new Date().toISOString().slice(0, 10)}.csv`;
            a.click();
            URL.revokeObjectURL(url);
          })
        }
        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-surface-2 px-3.5 text-sm font-medium transition active:scale-[0.98] hover:bg-border/70 disabled:opacity-60"
        title="Pergunta, resposta esperada (anotação) e fontes, para a planilha de homologação do script de acurácia"
      >
        <Download className="size-4" aria-hidden />
        Exportar casos de teste
      </button>
      {error && <span role="alert" className="text-xs text-danger">{error}</span>}
    </span>
  );
}
