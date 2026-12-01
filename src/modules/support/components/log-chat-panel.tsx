"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, FileSearch, RotateCcw, ShieldCheck, Sparkles, Square, X } from "lucide-react";
import { Markdown } from "@/modules/assistant/components/markdown";
import { SourcesList } from "@/modules/assistant/components/sources-list";
import { cn } from "@/lib/utils";
import { citedLines, linkLogCitations, suggestQuestions } from "../chat/context";
import type { ChatTurn } from "../chat/use-log-chat";
import type { EvidencePackage } from "../evidence";

type Chat = {
  turns: ChatTurn[];
  running: boolean;
  send: (question: string, pkg: EvidencePackage) => Promise<void>;
  stop: () => void;
  reset: () => void;
};

/**
 * Painel do assistente do log. Em telas largas fica docado ao lado do conteúdo (sem cobrir o
 * explorador); em telas estreitas sobrepõe a página. As citações [L123] das respostas são links
 * que abrem exatamente aquele evento no explorador.
 */
export function LogChatPanel({
  chat,
  pkg,
  onClose,
  onOpenLine,
}: {
  chat: Chat;
  pkg: EvidencePackage;
  onClose: () => void;
  onOpenLine: (line: number) => void;
}) {
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const knownLines = useMemo(
    () => new Set((pkg.logAnalysis?.keptErrorEvents ?? []).map((e) => e.line)),
    [pkg.logAnalysis],
  );
  const suggestions = useMemo(() => suggestQuestions(pkg), [pkg]);

  // Foco no campo ao abrir; Esc fecha.
  useEffect(() => {
    inputRef.current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Acompanha a resposta que chega.
  const last = chat.turns[chat.turns.length - 1];
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [chat.turns.length, last?.content.length]);

  function submit(question: string) {
    const text = question.trim();
    if (!text || chat.running) return;
    setDraft("");
    void chat.send(text, pkg);
  }

  return (
    <aside
      aria-label="Assistente do log"
      className={cn(
        "flex flex-col border-border bg-surface animate-slide-in-right",
        // celular/tablet e telas médias: gaveta sobreposta
        "fixed inset-y-0 right-0 z-50 w-full max-w-md border-l shadow-2xl",
        // telas largas: docado ao lado do conteúdo
        "@5xl/main:sticky @5xl/main:top-16 @5xl/main:z-10 @5xl/main:h-[calc(100dvh-5rem)] @5xl/main:w-auto @5xl/main:max-w-none @5xl/main:rounded-xl @5xl/main:border @5xl/main:shadow-none",
      )}
    >
      {/* Cabeçalho */}
      <div className="flex items-center gap-2 border-b border-border px-4 py-3">
        <span className="grid size-8 place-items-center rounded-lg bg-gradient-to-br from-[#753399] to-[#00dbff] text-white">
          <Sparkles className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Assistente do log</p>
          <p className="truncate text-xs text-muted">{pkg.logAnalysis?.fileName ?? "Análise atual"}</p>
        </div>
        {chat.turns.length > 0 && (
          <button
            type="button"
            onClick={chat.reset}
            title="Nova conversa"
            aria-label="Nova conversa"
            className="rounded-md p-1.5 text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
          >
            <RotateCcw className="size-4" aria-hidden />
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar assistente (Esc)"
          className="rounded-md p-1.5 text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>

      {/* Conversa */}
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {chat.turns.length === 0 ? (
          <div className="space-y-4 animate-fade-in">
            <div>
              <p className="text-sm font-medium">Pergunte sobre este log</p>
              <p className="mt-1 text-sm text-muted">
                Eu já conheço o resumo da análise, os problemas detectados, os reinícios e os erros mais relacionados à
                sua pergunta. Não precisa colar o log. Cada conclusão vem com a linha de origem para você conferir.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              {suggestions.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => submit(q)}
                  className="rounded-lg border border-border px-3 py-2 text-left text-sm transition active:scale-[0.99] hover:border-accent/50 hover:bg-surface-2"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          chat.turns.map((t, i) => {
            const isLast = i === chat.turns.length - 1;
            if (t.role === "user") {
              return (
                <div key={t.id} className="flex justify-end animate-fade-in">
                  <p className="max-w-[85%] rounded-2xl rounded-br-md bg-accent/15 px-3.5 py-2 text-sm break-words whitespace-pre-wrap">
                    {t.content}
                  </p>
                </div>
              );
            }
            const lines = citedLines(t.content).filter((n) => knownLines.has(n));
            const waiting = chat.running && isLast && !t.content && !t.error;
            return (
              <div key={t.id} className="space-y-2 animate-fade-in">
                {t.error ? (
                  <p role="alert" className="rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm text-danger">
                    {t.error}
                  </p>
                ) : waiting ? (
                  <div role="status" aria-label="Analisando" className="flex items-center gap-1.5 py-1">
                    {[0, 1, 2].map((d) => (
                      <span key={d} className="size-2 animate-pulse rounded-full bg-accent motion-reduce:animate-none" style={{ animationDelay: `${d * 150}ms` }} />
                    ))}
                  </div>
                ) : (
                  <div
                    onClickCapture={(e) => {
                      const href = (e.target as HTMLElement).closest("a")?.getAttribute("href") ?? "";
                      const m = /^#log-line-(\d+)$/.exec(href);
                      if (m) {
                        e.preventDefault();
                        e.stopPropagation();
                        onOpenLine(Number(m[1]));
                      }
                    }}
                  >
                    <Markdown text={linkLogCitations(t.content, knownLines)} sources={t.sources} />
                  </div>
                )}

                {lines.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 text-xs text-muted">
                      <FileSearch className="size-3.5" aria-hidden />
                      Evidências:
                    </span>
                    {lines.map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => onOpenLine(n)}
                        className="rounded-full border border-border px-2 py-0.5 font-mono text-[11px] transition-colors hover:border-accent/60 hover:bg-surface-2"
                      >
                        linha {n}
                      </button>
                    ))}
                  </div>
                )}
                {!chat.running && t.sources.some((s) => s.cited) && <SourcesList sources={t.sources} />}
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {/* Entrada */}
      <div className="border-t border-border p-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(draft);
          }}
          className="flex items-end gap-2"
        >
          <textarea
            ref={inputRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit(draft);
              }
            }}
            rows={2}
            maxLength={2000}
            placeholder="Pergunte sobre o log…"
            aria-label="Pergunta sobre o log"
            className="min-h-11 flex-1 resize-none rounded-lg border border-border bg-surface-2 px-3 py-2 text-sm transition-colors placeholder:text-muted hover:border-accent/50"
          />
          {chat.running ? (
            <button
              type="button"
              onClick={chat.stop}
              aria-label="Parar resposta"
              className="grid size-10 shrink-0 place-items-center rounded-lg border border-border transition active:scale-95 hover:bg-surface-2"
            >
              <Square className="size-4" aria-hidden />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!draft.trim()}
              aria-label="Enviar pergunta"
              className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground transition active:scale-95 hover:opacity-90 disabled:opacity-50"
            >
              <ArrowUp className="size-4" aria-hidden />
            </button>
          )}
        </form>
        <p className="mt-2 flex items-start gap-1.5 text-[11px] text-muted">
          <ShieldCheck className="mt-0.5 size-3 shrink-0 text-success" aria-hidden />
          Enter envia, Shift+Enter quebra a linha. Enviamos só o resumo da análise e trechos de erro relacionados, nunca o
          arquivo inteiro; senhas e tokens são ocultados. A IA pode errar: confira as linhas citadas.
        </p>
      </div>
    </aside>
  );
}
