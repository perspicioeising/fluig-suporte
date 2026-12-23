"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, CheckCircle2, FileSearch, ListChecks, Minus, RotateCcw, ShieldCheck, Sparkles, Square, Target, X } from "lucide-react";
import { FloatingChatButton } from "@/components/ui/floating-chat-button";
import { Markdown } from "@/modules/assistant/components/markdown";
import { SourcesList } from "@/modules/assistant/components/sources-list";
import { FeedbackButtons } from "@/modules/feedback/components/feedback-buttons";
import { cn } from "@/lib/utils";
import { citedLines, linkLogCitations, suggestQuestions } from "../chat/context";
import type { ChatTurn } from "../chat/use-log-chat";
import type { EvidencePackage } from "../evidence";
import { parseDiagnoses, parseDiagnosis, type Confidence, type ParsedDiagnosis } from "../chat/diagnosis";
import { formatLogTime } from "../format";

type Chat = {
  turns: ChatTurn[];
  running: boolean;
  send: (question: string, pkg: EvidencePackage, file?: File | null) => Promise<void>;
  retry: (pkg: EvidencePackage, file?: File | null) => Promise<void>;
  stop: () => void;
  reset: () => void;
};

const STEPS = ["Lendo o resumo da análise…", "Agrupando erros relacionados…", "Correlacionando com reinícios e configurações…", "Escrevendo a resposta com evidências…"];

const CONFIDENCE: Record<Confidence, { label: string; cls: string }> = {
  alta: { label: "Confiança alta", cls: "border-success/40 bg-success/10 text-success" },
  media: { label: "Confiança média", cls: "border-warning-line bg-warning-soft text-warning" },
  baixa: { label: "Confiança baixa", cls: "border-danger/40 bg-danger/10 text-danger" },
};

/** Etapas animadas enquanto a resposta não começa a chegar. */
function ThinkingSteps() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setI((n) => Math.min(n + 1, STEPS.length - 1)), 1400);
    return () => clearInterval(id);
  }, []);
  return (
    <ol role="status" aria-label="Analisando" className="space-y-1.5 py-1 text-sm">
      {STEPS.slice(0, i + 1).map((label, idx) => (
        <li key={label} className={cn("flex items-center gap-2 animate-fade-in", idx === i ? "text-foreground" : "text-muted")}>
          {idx === i ? (
            <span className="size-2 animate-pulse rounded-full bg-accent motion-reduce:animate-none" aria-hidden />
          ) : (
            <CheckCircle2 className="size-3.5 text-success" aria-hidden />
          )}
          {label}
        </li>
      ))}
    </ol>
  );
}

/**
 * Painel do assistente do log. Abre sob demanda como gaveta sobreposta (não espreme o explorador).
 * Mostra no topo o contexto sobre o qual a IA responde. As citações [L123] das respostas são links
 * que abrem exatamente aquele evento no explorador.
 */
export function LogChatPanel({
  chat,
  pkg,
  onClose,
  onMinimize,
  minimized = false,
  onOpenLine,
  file = null,
}: {
  chat: Chat;
  pkg: EvidencePackage;
  /** Arquivo analisado, quando ainda aberto na aba: a solicitação citada é procurada nele inteiro. */
  file?: File | null;
  onClose: () => void;
  /** Esconde o painel sem perder a conversa nem o rascunho (volta pelo botão flutuante). */
  onMinimize: () => void;
  minimized?: boolean;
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

  // Foco no campo ao abrir ou restaurar; Esc minimiza (a conversa continua).
  useEffect(() => {
    if (minimized) return;
    inputRef.current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onMinimize();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onMinimize, minimized]);

  // Acompanha a resposta que chega.
  const last = chat.turns[chat.turns.length - 1];
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [chat.turns.length, last?.content.length]);

  function submit(question: string) {
    const text = question.trim();
    if (!text || chat.running) return;
    setDraft("");
    void chat.send(text, pkg, file);
  }

  return (
    <aside
      aria-label="Assistente do log"
      hidden={minimized}
      className={cn(
        "flex flex-col border-border bg-surface animate-slide-in-right",
        // --hubble-overlay-top: no widget do Fluig, a altura da barra fixa do portal (o painel abre abaixo dela).
        "fixed top-[var(--hubble-overlay-top,0px)] bottom-0 right-0 z-50 w-full max-w-md border-l shadow-2xl",
        minimized && "hidden",
      )}
    >
      {/* Cabeçalho */}
      <div className="flex items-center gap-2 px-4 py-3">
        <span className="grid size-8 place-items-center rounded-lg bg-accent/15 text-accent">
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
          onClick={onMinimize}
          title="Minimizar (Esc): a conversa continua"
          aria-label="Minimizar assistente (Esc)"
          className="rounded-md p-1.5 text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
        >
          <Minus className="size-4" aria-hidden />
        </button>
        <button
          type="button"
          onClick={onClose}
          title="Fechar"
          aria-label="Fechar assistente"
          className="rounded-md p-1.5 text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>

      {/* Contexto ativo */}
      {pkg.logAnalysis && (
        <div className="mx-4 flex flex-wrap items-center gap-1.5 rounded-lg bg-surface-2/60 px-3 py-2 text-[11px] text-muted">
          <span className="font-medium text-foreground">Contexto:</span>
          <span>{pkg.logAnalysis.summary.totalEvents.toLocaleString("pt-BR")} eventos</span>
          {pkg.logAnalysis.summary.firstEpochMs !== null && pkg.logAnalysis.summary.lastEpochMs !== null && (
            <span>
              · {formatLogTime(pkg.logAnalysis.summary.firstEpochMs, false)} → {formatLogTime(pkg.logAnalysis.summary.lastEpochMs, false)}
            </span>
          )}
          <span>· {pkg.logAnalysis.findings.length} problema(s) detectado(s)</span>
          {pkg.configs.length > 0 && <span>· {pkg.configs.length} config.</span>}
        </div>
      )}

      {/* Conversa */}
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {chat.turns.length === 0 ? (
          <div className="space-y-4 animate-fade-in">
            <div>
              <p className="text-sm font-medium">Pergunte sobre este log</p>
              <p className="mt-1 text-sm text-muted">
                Eu já conheço o resumo da análise, os problemas detectados, os reinícios e os erros mais relacionados à
                sua pergunta. Cite o número da solicitação ou cole o trecho da mensagem e eu procuro no log inteiro, com a contagem exata. Não precisa colar o log. Cada
                conclusão vem com a linha de origem para você conferir.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              {suggestions.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => submit(q)}
                  className="rounded-lg bg-surface-2 px-3 py-2 text-left text-sm transition active:scale-[0.99] hover:border-accent/50 hover:bg-surface-2"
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
            // Com o arquivo aberto, qualquer linha citada abre no explorador (INFO inclusive, lida do arquivo).
            const known = file ? new Set([...knownLines, ...citedLines(t.content)]) : knownLines;
            const lines = citedLines(t.content).filter((n) => known.has(n));
            const waiting = chat.running && isLast && !t.content && !t.error;
            // Só estrutura em cartões quando a resposta terminou (evita saltos de layout no streaming).
            const diagnosis = !t.error && !(chat.running && isLast) ? parseDiagnosis(t.content) : null;
            const multi = !diagnosis && !t.error && !(chat.running && isLast) ? parseDiagnoses(t.content) : null;
            return (
              <div key={t.id} className="space-y-2 animate-fade-in">
                {t.error ? (
                  <div role="alert" className="space-y-3 rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm">
                    <p className="text-danger">{t.error}</p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void chat.retry(pkg, file)}
                        disabled={chat.running}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition active:scale-[0.98] hover:opacity-90 disabled:opacity-60"
                      >
                        <RotateCcw className="size-3.5" aria-hidden />
                        Tentar novamente
                      </button>
                      <button
                        type="button"
                        onClick={onClose}
                        className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-surface-2 px-3 text-xs font-medium text-foreground transition active:scale-[0.98] hover:bg-border/70 disabled:pointer-events-none disabled:opacity-50"
                      >
                        Ver análise local (sem IA)
                      </button>
                    </div>
                  </div>
                ) : waiting && t.status ? (
                  <p role="status" className="flex items-center gap-2 py-1 text-sm">
                    <span className="size-2 animate-pulse rounded-full bg-accent motion-reduce:animate-none" aria-hidden />
                    {t.status}
                  </p>
                ) : waiting ? (
                  <ThinkingSteps />
                ) : diagnosis ? (
                  <div
                    className="space-y-3"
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
                    {diagnosis.intro && <Markdown text={linkLogCitations(diagnosis.intro, known)} sources={t.sources} />}
                    <DiagnosisBlocks d={diagnosis} sources={t.sources} knownLines={known} />
                  </div>
                ) : multi ? (
                  <div
                    className="space-y-4"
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
                    {multi.intro && <Markdown text={linkLogCitations(multi.intro, known)} sources={t.sources} />}
                    {multi.sections.map((sec, si) => (
                      <article key={si} className="space-y-2.5">
                        {sec.title && <h3 className="text-sm font-semibold">{sec.title}</h3>}
                        {sec.diagnosis ? (
                          <>
                            {sec.diagnosis.intro && <Markdown text={linkLogCitations(sec.diagnosis.intro, known)} sources={t.sources} />}
                            <DiagnosisBlocks d={sec.diagnosis} sources={t.sources} knownLines={known} />
                          </>
                        ) : (
                          <Markdown text={linkLogCitations(sec.body, known)} sources={t.sources} />
                        )}
                      </article>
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
                    <Markdown text={linkLogCitations(t.content, known)} sources={t.sources} />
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
                        className="rounded-full bg-surface-2 px-2 py-0.5 font-mono text-[11px] transition-colors hover:border-accent/60 hover:bg-surface-2"
                      >
                        linha {n}
                      </button>
                    ))}
                  </div>
                )}
                {!(chat.running && isLast) && !t.error && t.content && (
                  <FeedbackButtons
                    surface="log"
                    messageKey={t.id}
                    question={chat.turns.slice(0, i).findLast((x) => x.role === "user")?.content}
                    answer={t.content}
                    sources={t.sources}
                  />
                )}
                {!chat.running && t.sources.some((s) => s.cited) && <SourcesList sources={t.sources} />}
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {/* Entrada */}
      <div className="p-3">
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
            className="min-h-11 flex-1 resize-none rounded-lg bg-surface px-3 py-2 text-sm placeholder:text-muted ring-1 ring-border transition focus:ring-2 focus:ring-accent focus:outline-none"
          />
          {chat.running ? (
            <button
              type="button"
              onClick={chat.stop}
              aria-label="Parar resposta"
              className="grid size-10 shrink-0 place-items-center rounded-lg bg-surface-2 transition active:scale-95 hover:bg-surface-2"
            >
              <Square className="size-4" aria-hidden />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!draft.trim()}
              aria-label="Enviar pergunta"
              className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground transition active:scale-95 hover:opacity-90 disabled:opacity-50"
            >
              <ArrowUp className="size-4" aria-hidden />
            </button>
          )}
        </form>
        <p className="mt-2 flex items-start gap-1.5 text-[11px] text-muted">
          <ShieldCheck className="mt-0.5 size-3 shrink-0 text-success" aria-hidden />
          Enter envia, Shift+Enter quebra a linha. Números e mensagens citados na pergunta são procurados no arquivo inteiro,
          aqui no navegador; para a IA vão só o resumo, as contagens e uma amostra das linhas, nunca o arquivo; senhas e tokens são ocultados. A IA pode errar: confira as linhas citadas.
        </p>
      </div>
    </aside>
  );
}

/** Botão flutuante do assistente do log: abrir (fechado) ou restaurar (minimizado). */
export function LogChatLauncher({
  mode,
  running,
  messages,
  onClick,
}: {
  mode: "open" | "restore";
  running: boolean;
  messages: number;
  onClick: () => void;
}) {
  return (
    <FloatingChatButton
      label={mode === "open" ? "Perguntar à IA" : "Assistente do log"}
      ariaLabel={mode === "open" ? "Abrir o assistente do log" : "Restaurar o assistente do log"}
      running={running}
      count={mode === "restore" ? messages : 0}
      onClick={onClick}
    />
  );
}

/** Blocos de um diagnóstico: causa provável (com o selo de confiança), evidências e próximo passo. */
function DiagnosisBlocks({ d, sources, knownLines }: { d: ParsedDiagnosis; sources: ChatTurn["sources"]; knownLines: Set<number> }) {
  return (
    <>
      <section className="space-y-2 rounded-xl bg-surface-2/50 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted uppercase">
            <Target className="size-3.5" aria-hidden />
            Causa provável
          </span>
          {d.confidence && (
            <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-medium", CONFIDENCE[d.confidence].cls)}>
              {CONFIDENCE[d.confidence].label}
            </span>
          )}
        </div>
        <Markdown text={linkLogCitations(d.cause, knownLines)} sources={sources} />
      </section>
      {d.evidence && (
        <section className="space-y-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted uppercase">
            <FileSearch className="size-3.5" aria-hidden />
            Evidências
          </span>
          <Markdown text={linkLogCitations(d.evidence, knownLines)} sources={sources} />
        </section>
      )}
      {d.next && (
        <section className="space-y-2 rounded-xl border border-accent/30 bg-accent/5 p-3">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-accent uppercase">
            <ListChecks className="size-3.5" aria-hidden />
            Próximo passo
          </span>
          <Markdown text={linkLogCitations(d.next, knownLines)} sources={sources} />
        </section>
      )}
    </>
  );
}
