"use client";

import { useState, useTransition } from "react";
import { Bot, ChevronDown, Download, ExternalLink, LoaderCircle, MessageSquareText, Sparkles, ThumbsDown, ThumbsUp, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import { Markdown } from "@/modules/assistant/components/markdown";
import { exportTestCases, reviewFeedback } from "../actions";
import type { FeedbackItem } from "../queries";
import { REASON_LABEL, STATUSES, STATUS_LABEL, SURFACE_LABEL, type FeedbackStatus } from "../schemas";

const STATUS_CLS: Record<FeedbackStatus, string> = {
  novo: "bg-warning/15 text-warning",
  revisado: "bg-accent/12 text-accent",
  virou_teste: "bg-success/12 text-success",
  descartado: "bg-surface-2 text-muted",
};

/** O que cada decisão significa, para quem revisa escolher sem dúvida. */
const STATUS_HINT: Record<Exclude<FeedbackStatus, "novo">, string> = {
  revisado: "Lida e resolvida (ou certa). Caso pontual: não precisa ser testada de novo. É o destino da maioria.",
  virou_teste: "Pergunta de referência, certa ou errada: problema frequente ou crítico que deve continuar certo a cada mudança. Na anotação, a resposta esperada e as URLs que ela deve citar.",
  descartado: "Não procede: clique errado, fora do assunto do Fluig ou sem como avaliar.",
};

const dateTime = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
/** Uma linha de prévia da resposta, sem a marcação do Markdown. */
const preview = (md: string | null) => (md ?? "").replace(/[#*_`>|[\]-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 180);

/**
 * Uma avaliação na fila: a linha mostra nota, tela, motivo, cliente, data, a pergunta e a prévia da
 * resposta. Aberta, mostra a conversa como o usuário viu (resposta em Markdown, com as fontes) e,
 * ao lado, a revisão.
 */
export function ReviewItem({ item }: { item: FeedbackItem }) {
  const [open, setOpen] = useState(false);
  const [full, setFull] = useState(false);
  const [status, setStatus] = useState<FeedbackStatus>(item.status);
  const [note, setNote] = useState(item.review_note ?? "");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const good = item.rating > 0;
  const long = (item.answer?.length ?? 0) > 1200;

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
    <li className={cn("rounded-xl ring-1 transition-colors", open ? "bg-surface-2/30 ring-border" : "ring-border/50 hover:ring-border")}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-start gap-3 px-4 py-3 text-left">
        <span className={cn("mt-0.5 grid size-8 shrink-0 place-items-center rounded-full", item.origin === "automatico" ? "bg-warning/12 text-warning" : good ? "bg-success/12 text-success" : "bg-danger/12 text-danger")}>
          {item.origin === "automatico" ? <Bot className="size-4" aria-label="Detectada automaticamente" /> : good ? <ThumbsUp className="size-4" aria-label="Boa" /> : <ThumbsDown className="size-4" aria-label="Ruim" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            <span className="rounded-md bg-surface-2 px-1.5 py-0.5 font-medium text-foreground">{SURFACE_LABEL[item.surface]}</span>
            {item.origin === "automatico" && (
              <span className="inline-flex items-center gap-1 rounded-md bg-warning/12 px-1.5 py-0.5 font-medium text-warning" title="O Fluig Hubble respondeu que a documentação importada não tem a informação">
                <Bot className="size-3" aria-hidden /> Lacuna detectada
              </span>
            )}
            {item.reason && item.origin !== "automatico" && <span className="rounded-md bg-danger/10 px-1.5 py-0.5 font-medium text-danger">{REASON_LABEL[item.reason]}</span>}
            <span>{item.workspace ?? "cliente não identificado"}</span>
            <span aria-hidden>·</span>
            <span>{dateTime(item.created_at)}</span>
            {item.comment && (
              <span className="inline-flex items-center gap-1 text-foreground/80">
                <MessageSquareText className="size-3" aria-hidden /> comentário
              </span>
            )}
          </span>
          <span className="mt-1 block truncate text-sm font-medium">{item.question || "(sem pergunta registrada)"}</span>
          {!open && item.answer && <span className="mt-0.5 block truncate text-xs text-muted">{preview(item.answer)}</span>}
        </span>
        <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium", STATUS_CLS[status])}>{STATUS_LABEL[status]}</span>
        <ChevronDown className={cn("mt-1 size-4 shrink-0 text-muted transition-transform", open && "rotate-180")} aria-hidden />
      </button>

      {open && (
        <div className="grid gap-4 border-t border-border/60 p-4 animate-fade-in @5xl/main:grid-cols-[minmax(0,1fr)_20rem]">
          {/* Conversa, como o usuário viu */}
          <div className="min-w-0 space-y-3">
            {item.comment && (
              <div className="rounded-lg border border-danger/25 bg-danger/5 p-3 text-sm">
                <p className="mb-1 text-[11px] font-medium tracking-wide text-muted uppercase">O que o usuário disse</p>
                {item.comment}
              </div>
            )}
            <div className="flex gap-2.5">
              <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-surface-2 text-muted">
                <UserRound className="size-3.5" aria-hidden />
              </span>
              <p className="min-w-0 flex-1 rounded-2xl rounded-tl-md bg-accent/12 px-3.5 py-2.5 text-sm whitespace-pre-wrap">{item.question || "—"}</p>
            </div>
            <div className="flex gap-2.5">
              <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-linear-to-br from-primary to-accent text-primary-foreground">
                <Sparkles className="size-3.5" aria-hidden />
              </span>
              <div className="min-w-0 flex-1 rounded-2xl rounded-tl-md bg-surface px-3.5 py-3 ring-1 ring-border/60">
                <div className={cn("relative", long && !full && "max-h-80 overflow-hidden")}>
                  {item.answer ? <Markdown text={item.answer} /> : <p className="text-sm text-muted">—</p>}
                  {long && !full && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-linear-to-t from-surface to-transparent" aria-hidden />}
                </div>
                {long && (
                  <button type="button" onClick={() => setFull(!full)} className="mt-2 text-xs font-medium text-accent hover:underline">
                    {full ? "Mostrar menos" : "Mostrar a resposta inteira"}
                  </button>
                )}
                {item.sources.length > 0 && (
                  <div className="mt-3 border-t border-border/60 pt-2.5">
                    <p className="mb-1.5 text-[11px] font-medium tracking-wide text-muted uppercase">Fontes usadas</p>
                    <ul className="flex flex-wrap gap-1.5">
                      {item.sources.map((s, i) => (
                        <li key={i} className="min-w-0">
                          {s.url ? (
                            <a
                              href={s.url}
                              target="_blank"
                              rel="noreferrer"
                              title={s.url}
                              className="inline-flex max-w-72 items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1 text-xs transition-colors hover:text-accent"
                            >
                              <span className="text-muted tabular-nums">{i + 1}</span>
                              <span className="truncate">{s.title || s.url}</span>
                              <ExternalLink className="size-3 shrink-0" aria-hidden />
                            </a>
                          ) : (
                            <span className="inline-flex max-w-72 items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1 text-xs">
                              <span className="text-muted tabular-nums">{i + 1}</span>
                              <span className="truncate">{s.title}</span>
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Revisão */}
          <aside className="space-y-3 self-start rounded-xl bg-surface p-3.5 ring-1 ring-border/60 @5xl/main:sticky @5xl/main:top-20">
            <p className="text-sm font-semibold">Revisão</p>
            <div className="space-y-1.5" role="radiogroup" aria-label="Decisão">
              {STATUSES.filter((s): s is Exclude<FeedbackStatus, "novo"> => s !== "novo").map((s) => (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={status === s}
                  disabled={pending}
                  onClick={() => save(s)}
                  className={cn(
                    "w-full rounded-lg px-3 py-2 text-left ring-1 transition disabled:opacity-60",
                    status === s ? "bg-primary/10 ring-primary/60" : "ring-border/70 hover:bg-surface-2",
                  )}
                >
                  <span className="block text-sm font-medium">{STATUS_LABEL[s]}</span>
                  <span className="block text-xs text-muted">{STATUS_HINT[s]}</span>
                </button>
              ))}
            </div>
            <label className="block space-y-1">
              <span className="text-xs text-muted">Anotação (causa, o que foi feito ou a resposta esperada)</span>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value.slice(0, 2000))}
                onBlur={() => note !== (item.review_note ?? "") && status !== "novo" && save(status)}
                rows={4}
                placeholder="Revisado: a causa e o que foi feito. Caso de teste: a resposta esperada e as URLs que ela deve citar (sem URL, o teste não confere a fonte)."
                className="w-full resize-y rounded-lg bg-surface-2/60 px-3 py-2 text-sm outline-none ring-1 ring-border focus:ring-accent"
              />
            </label>
            <div className="flex min-h-5 flex-wrap items-center gap-2 text-xs">
              {status !== "novo" && (
                <button type="button" disabled={pending} onClick={() => save("novo")} className="text-muted hover:text-foreground">
                  Voltar para revisar
                </button>
              )}
              {pending && <LoaderCircle className="size-3.5 animate-spin text-muted" aria-label="Salvando" />}
              {saved && !pending && <span role="status" className="text-success">Salvo</span>}
              {error && <span role="alert" className="text-danger">{error}</span>}
            </div>
            {(item.meta.build || item.meta.prompt || item.meta.kb) && (
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 border-t border-border/60 pt-2.5 text-[11px] text-muted" title="Configuração do Fluig Hubble quando a resposta foi avaliada">
                {item.meta.build && (<><dt>Versão do app</dt><dd className="truncate font-mono text-foreground/80">{item.meta.build}</dd></>)}
                {item.meta.prompt && (<><dt>Prompt</dt><dd className="truncate font-mono text-foreground/80">{item.meta.prompt}</dd></>)}
                {item.meta.kb && (<><dt>Base (LYNN)</dt><dd className="truncate font-mono text-foreground/80" title={item.meta.kb}>{item.meta.kb.slice(0, 8)}</dd></>)}
              </dl>
            )}
          </aside>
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
