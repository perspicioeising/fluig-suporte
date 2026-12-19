"use client";

import { useState, useTransition } from "react";
import { Check, ThumbsDown, ThumbsUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { removeFeedback, submitFeedback } from "../actions";
import { REASONS, REASON_LABEL, type Reason, type Surface } from "../schemas";

type Props = {
  surface: Surface;
  /** Identifica a resposta (id da mensagem ou do turno). */
  messageKey: string;
  question?: string | null;
  answer: string;
  sources?: { title?: string | null; url?: string | null }[];
  /** Pergunta curta antes dos botões (ex.: "Este artigo resolveu?"). */
  label?: string;
};

const btn =
  "inline-flex size-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-foreground disabled:opacity-50 aria-pressed:bg-surface-2";

/**
 * 👍/👎 de uma resposta da IA. O 👎 grava na hora e abre motivos e comentário opcionais (que
 * atualizam a mesma avaliação); clicar de novo no botão escolhido retira a avaliação.
 */
export function FeedbackButtons({ surface, messageKey, question, answer, sources = [], label }: Props) {
  const [rating, setRating] = useState<1 | -1 | null>(null);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<Reason | null>(null);
  const [comment, setComment] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const payload = (r: 1 | -1, extra: { reason?: Reason | null; comment?: string } = {}) => ({
    surface,
    messageKey,
    rating: r,
    question: question ?? null,
    answer,
    sources: sources.map((s) => ({ title: s.title ?? "", url: s.url ?? "" })),
    ...extra,
  });

  function vote(r: 1 | -1) {
    setError(null);
    setSent(false);
    start(async () => {
      if (rating === r) {
        const res = await removeFeedback(surface, messageKey);
        if (!res.ok) return setError(res.error);
        setRating(null);
        setOpen(false);
        return;
      }
      const res = await submitFeedback(payload(r));
      if (!res.ok) return setError(res.error);
      setRating(r);
      setOpen(r === -1);
      if (r === 1) setSent(true);
    });
  }

  function sendDetails() {
    setError(null);
    start(async () => {
      const res = await submitFeedback(payload(-1, { reason, comment }));
      if (!res.ok) return setError(res.error);
      setOpen(false);
      setSent(true);
    });
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-0.5">
        {label && <span className="mr-1 text-xs text-muted">{label}</span>}
        <button type="button" className={cn(btn, rating === 1 && "text-success")} aria-pressed={rating === 1} disabled={pending} onClick={() => vote(1)} title="Resposta boa" aria-label="Resposta boa">
          <ThumbsUp className="size-3.5" aria-hidden />
        </button>
        <button type="button" className={cn(btn, rating === -1 && "text-danger")} aria-pressed={rating === -1} disabled={pending} onClick={() => vote(-1)} title="Resposta ruim" aria-label="Resposta ruim">
          <ThumbsDown className="size-3.5" aria-hidden />
        </button>
        {sent && (
          <span role="status" className="ml-1 inline-flex items-center gap-1 text-xs text-muted animate-fade-in">
            <Check className="size-3.5 text-success" aria-hidden />
            Obrigado, isso ajuda a melhorar as respostas.
          </span>
        )}
        {error && (
          <span role="alert" className="ml-1 text-xs text-danger">
            {error}
          </span>
        )}
      </div>
      {open && (
        <div className="max-w-xl space-y-2.5 rounded-xl bg-surface-2/60 p-3 animate-fade-in">
          <p className="text-xs font-medium">O que não ficou bom? (opcional)</p>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Motivo">
            {REASONS.map((r) => (
              <button
                key={r}
                type="button"
                role="radio"
                aria-checked={reason === r}
                onClick={() => setReason(reason === r ? null : r)}
                className={cn(
                  "rounded-full px-2.5 py-1 text-xs ring-1 transition-colors",
                  reason === r ? "bg-accent/15 text-foreground ring-accent/60" : "text-muted ring-border hover:text-foreground",
                )}
              >
                {REASON_LABEL[r]}
              </button>
            ))}
          </div>
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value.slice(0, 1000))}
            rows={2}
            placeholder="O que faltou ou estava errado? Não cole dados de cliente."
            aria-label="Comentário"
            className="w-full resize-y rounded-lg bg-surface px-3 py-2 text-sm outline-none ring-1 ring-border focus:ring-accent"
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={sendDetails}
              disabled={pending}
              className="inline-flex h-8 items-center rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground transition active:scale-[0.98] hover:opacity-90 disabled:opacity-60"
            >
              Enviar
            </button>
            <button type="button" onClick={() => setOpen(false)} className="h-8 rounded-lg px-3 text-xs text-muted hover:text-foreground">
              Agora não
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
