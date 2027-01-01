"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowUp, BookOpen, FileSearch, Check, CheckCircle2, Code2, Copy, KeyRound, ListTree, MessageSquarePlus, PanelLeft, Search, Sparkles, Square, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { deleteConversation, loadConversations } from "../actions";
import { groupConversations, textForCopy } from "../copy-text";
import { FeedbackButtons } from "@/modules/feedback/components/feedback-buttons";
import { useChatStream } from "../use-chat";
import type { ChatMessage, ConversationSummary } from "../types";
import { Markdown } from "./markdown";
import { SourcesList } from "./sources-list";
import { looksLikeLargeLog } from "../log-paste";
import { condenseStackTrace, hasStackFrames } from "../stack-condense";

const SUGGESTIONS = [
  { icon: KeyRound, tag: "Autenticação", text: "Como autenticar na API pública do Fluig com OAuth 1.0a?" },
  { icon: ListTree, tag: "SOAP", text: "O que faz o método getAvailableDatasets do ECMDatasetService?" },
  { icon: BookOpen, tag: "REST", text: "Quais APIs REST posso usar para trabalhar com formulários?" },
  { icon: Code2, tag: "Código", text: "Mostre um exemplo em JavaScript chamando a API pública para obter o usuário atual." },
];
const MAX_CHARS = 4000;
const STEPS = ["Buscando na documentação oficial…", "Escolhendo os trechos mais relevantes…", "Escrevendo a resposta com as fontes…"];

/** Etapas animadas enquanto a resposta não chega (o LYNN responde de uma vez). */
function ThinkingSteps() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setI((n) => Math.min(n + 1, STEPS.length - 1)), 1600);
    return () => clearInterval(id);
  }, []);
  return (
    <ol role="status" aria-label="Consultando a documentação" className="space-y-1.5 text-sm">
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

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          /* sem permissão de clipboard */
        }
      }}
      className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
    >
      {copied ? <Check className="size-3.5 text-success" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
      {copied ? "Copiado" : "Copiar"}
    </button>
  );
}

const timeOf = (iso: string, today: boolean) =>
  new Date(iso).toLocaleString("pt-BR", today ? { hour: "2-digit", minute: "2-digit" } : { day: "2-digit", month: "2-digit" });

export function AssistantChat({
  initialConversationId,
  initialMessages,
  initialConversations,
  initialTotal,
  initialLoaded,
  initialInput = "",
  syncUrl = true,
  onNavigate,
}: {
  initialConversationId: string | null;
  initialMessages: ChatMessage[];
  initialConversations: ConversationSummary[];
  /** Total de conversas do usuário e quantas da lista vieram da paginação (sem a ativa avulsa). */
  initialTotal: number;
  initialLoaded: number;
  initialInput?: string;
  /** Grava a conversa em ?c= (no widget do Fluig, não: a URL é a do portal). */
  syncUrl?: boolean;
  /** Abrir conversa (id) ou começar uma nova (null) sem navegar (widget do Fluig). Sem isso, abre por link. */
  onNavigate?: (conversationId: string | null) => void;
}) {
  const [conversations, setConversations] = useState(initialConversations);
  const [input, setInput] = useState(initialInput);
  /** Aviso do que foi feito com o último texto colado (stack trace condensado). */
  const [pasteNotice, setPasteNotice] = useState<string | null>(null);
  /** O texto colado era um log grande? Vale mesmo depois de condensado (o condensado já não parece grande). */
  const [pastedLargeLog, setPastedLargeLog] = useState(false);
  const overLimit = input.length > MAX_CHARS;
  const [filter, setFilter] = useState("");
  const [total, setTotal] = useState(initialTotal);
  // Quantas conversas já vieram do servidor, em ordem: é o offset da próxima página.
  const [loaded, setLoaded] = useState(initialLoaded);
  const [loadingMore, startLoadingMore] = useTransition();
  const [loadError, setLoadError] = useState(false);
  // Busca no servidor quando nem tudo foi carregado: o filtro local não acharia as conversas antigas.
  const [remote, setRemote] = useState<{ term: string; items: ConversationSummary[]; total: number } | null>(null);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  // Telas estreitas: a lista de conversas abre por cima, pelo botão do cabeçalho.
  const [showList, setShowList] = useState(false);
  const [now] = useState(() => Date.now());
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const { messages, streaming, error, conversationId, send: streamSend, stop, reset } = useChatStream({
    initialMessages,
    initialConversationId,
    onConversationCreated: (id, title) => {
      setConversations((prev) => [{ id, title, updated_at: new Date().toISOString() }, ...prev]);
      setTotal((t) => t + 1);
      setLoaded((n) => n + 1);
      if (syncUrl) window.history.replaceState(null, "", `/assistente?c=${id}`);
    },
  });

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  const hasMore = loaded < total;
  const term = filter.trim().toLowerCase();
  const useRemote = term !== "" && hasMore;

  // Busca no servidor (com espera curta entre teclas) quando há conversas ainda não carregadas.
  useEffect(() => {
    if (!useRemote) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const page = await loadConversations({ offset: 0, search: term });
      if (cancelled) return;
      setRemote({ term, items: page.items, total: Math.max(page.total, 0) });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [term, useRemote]);

  const searching = useRemote && remote?.term !== term;
  const visible = useMemo(() => {
    const list = !term
      ? conversations
      : useRemote
        ? remote?.term === term
          ? remote.items
          : []
        : conversations.filter((c) => (c.title ?? "").toLowerCase().includes(term));
    // A conversa aberta pode ter entrado avulsa (fora da página): a ordem vem sempre da data.
    return [...list].sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
  }, [conversations, term, useRemote, remote]);
  const groups = useMemo(() => groupConversations(visible, now), [visible, now]);

  function loadMore() {
    if (loadingMore || !hasMore) return;
    startLoadingMore(async () => {
      const page = await loadConversations({ offset: loaded });
      if (page.total < 0) {
        setLoadError(true);
        return;
      }
      setLoadError(false);
      setConversations((prev) => {
        const ids = new Set(prev.map((c) => c.id));
        return [...prev, ...page.items.filter((c) => !ids.has(c.id))];
      });
      setLoaded((n) => n + page.items.length);
      setTotal(page.items.length === 0 ? loaded : page.total);
    });
  }

  // Carrega a próxima página quando o fim da lista aparece na rolagem.
  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || !hasMore || term || loadError) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) loadMore();
    });
    io.observe(el);
    return () => io.disconnect();
  });

  const current = conversations.find((c) => c.id === conversationId);

  function newConversation() {
    reset();
    setShowList(false);
    if (syncUrl) window.history.replaceState(null, "", "/assistente");
    onNavigate?.(null);
    inputRef.current?.focus();
  }

  async function send(text: string) {
    if (!text.trim() || streaming || text.length > MAX_CHARS) return;
    setInput("");
    setPasteNotice(null);
    setPastedLargeLog(false);
    await streamSend(text);
  }

  return (
    <div className="relative grid h-[calc(100dvh-7.5rem)] min-h-[28rem] gap-4 @3xl/main:grid-cols-[17rem_minmax(0,1fr)]">
      {/* Conversas */}
      <aside
        aria-label="Conversas"
        className={cn(
          "flex min-h-0 flex-col gap-3 rounded-xl bg-surface p-3 shadow-sm",
          "absolute inset-y-0 left-0 z-20 w-72 @3xl/main:static @3xl/main:w-auto",
          showList ? "flex" : "hidden @3xl/main:flex",
        )}
      >
        <button
          type="button"
          onClick={newConversation}
          className="inline-flex h-9 w-full shrink-0 items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-sm font-medium text-primary-foreground transition active:scale-[0.98] hover:opacity-90"
        >
          <MessageSquarePlus className="size-4" aria-hidden />
          Nova conversa
        </button>
        {total > 5 && (
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted" aria-hidden />
            <input
              type="search"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Buscar conversa"
              aria-label="Buscar conversa"
              className="h-8 w-full rounded-lg bg-surface-2/60 pr-2 pl-8 text-xs placeholder:text-muted focus:ring-2 focus:ring-accent focus:outline-none"
            />
          </div>
        )}
        <nav className="-mx-1 min-h-0 flex-1 space-y-4 overflow-y-auto px-1">
          {conversations.length === 0 && <p className="px-1 pt-2 text-xs text-muted">Suas conversas aparecem aqui.</p>}
          {conversations.length > 0 && groups.length === 0 && !searching && (
            <p className="px-1 pt-2 text-xs text-muted">Nenhuma conversa com esse termo.</p>
          )}
          {searching && <p className="px-1 pt-2 text-xs text-muted">Buscando em todas as conversas…</p>}
          {groups.map((g, gi) => (
            <div key={g.label}>
              <p className="px-2 pb-1 text-[11px] font-medium tracking-wide text-muted uppercase">{g.label}</p>
              <ul className="space-y-0.5">
                {g.items.map((c) => {
                  const active = c.id === conversationId;
                  return (
                    <li key={c.id} className="group relative">
                      <Link
                        href={`/assistente?c=${c.id}`}
                        aria-current={active ? "page" : undefined}
                        onClick={(e) => {
                          setShowList(false);
                          if (onNavigate) {
                            e.preventDefault();
                            onNavigate(c.id);
                          }
                        }}
                        title={c.title ?? undefined}
                        className={cn(
                          "flex items-center gap-2 rounded-lg py-1.5 pr-8 pl-2 text-sm transition-colors hover:bg-surface-2",
                          active ? "bg-surface-2 font-medium text-foreground" : "text-foreground/85",
                        )}
                      >
                        <span className="min-w-0 flex-1 truncate">{c.title || "Sem título"}</span>
                        <span className="shrink-0 text-[10px] text-muted tabular-nums group-hover:opacity-0">{timeOf(c.updated_at, gi === 0 && g.label === "Hoje")}</span>
                      </Link>
                      <form
                        className="absolute top-1/2 right-1 -translate-y-1/2"
                        action={async (formData) => {
                          await deleteConversation(formData);
                          setConversations((prev) => prev.filter((x) => x.id !== c.id));
                          setRemote((r) => (r ? { ...r, items: r.items.filter((x) => x.id !== c.id) } : r));
                          setTotal((t) => Math.max(0, t - 1));
                          setLoaded((n) => Math.max(0, n - 1));
                          if (active) newConversation();
                        }}
                      >
                        <input type="hidden" name="id" value={c.id} />
                        <button
                          type="submit"
                          aria-label={`Excluir conversa ${c.title ?? ""}`}
                          title="Excluir conversa"
                          className="rounded p-1 text-muted opacity-0 transition group-hover:opacity-100 hover:text-danger focus:opacity-100"
                        >
                          <Trash2 className="size-3.5" aria-hidden />
                        </button>
                      </form>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          {!term && hasMore && (
            <div ref={loadMoreRef} className="px-1 pb-1">
              <button
                type="button"
                onClick={loadMore}
                disabled={loadingMore}
                className="h-8 w-full rounded-lg text-xs text-muted transition-colors hover:bg-surface-2 hover:text-foreground disabled:opacity-60"
              >
                {loadingMore ? "Carregando…" : loadError ? "Falhou. Tentar de novo" : `Carregar mais (${total - loaded} restantes)`}
              </button>
            </div>
          )}
        </nav>
        {total > 0 && (
          <p className="shrink-0 px-1 text-[11px] text-muted tabular-nums">
            {term
              ? `${visible.length}${useRemote && remote?.term === term && remote.total > remote.items.length ? ` de ${remote.total}` : ""} encontrada${visible.length === 1 ? "" : "s"}`
              : `${total} conversa${total === 1 ? "" : "s"}${hasMore ? ` · ${loaded} carregadas` : ""}`}
          </p>
        )}
      </aside>
      {showList && <div aria-hidden onClick={() => setShowList(false)} className="absolute inset-0 z-10 rounded-xl bg-black/40 @3xl/main:hidden" />}

      {/* Conversa */}
      <section aria-label="Conversa" className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl bg-surface shadow-sm">
        <header className="flex items-center gap-2 border-b border-border/60 px-4 py-2.5">
          <button
            type="button"
            onClick={() => setShowList(true)}
            aria-label="Mostrar conversas"
            className="rounded-md p-1.5 text-muted hover:bg-surface-2 hover:text-foreground @3xl/main:hidden"
          >
            <PanelLeft className="size-4" aria-hidden />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{current?.title || (messages.length ? "Conversa" : "Nova conversa")}</p>
            <p className="truncate text-xs text-muted">Respostas com a documentação oficial do Fluig, citando as fontes</p>
          </div>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={newConversation}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
            >
              <MessageSquarePlus className="size-3.5" aria-hidden />
              Nova
            </button>
          )}
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto" aria-live="polite" aria-busy={streaming}>
          <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-6">
            {messages.length === 0 ? (
              <div className="flex flex-col items-center pt-6 text-center @2xl/main:pt-12">
                <span className="grid size-12 place-items-center rounded-2xl bg-linear-to-br from-primary to-accent text-primary-foreground shadow-lg">
                  <Sparkles className="size-6" aria-hidden />
                </span>
                <h2 className="mt-4 text-xl font-semibold tracking-tight">Como posso ajudar?</h2>
                <p className="mt-1 max-w-lg text-sm text-muted">
                  Respondo com base na documentação oficial importada (REST, SOAP, SDK, TDN e Central de Atendimento) e cito as
                  fontes. Quando não houver informação suficiente, eu aviso.
                </p>
                <div className="mt-8 grid w-full gap-2 text-left @xl/main:grid-cols-2">
                  {SUGGESTIONS.map(({ icon: Icon, tag, text }) => (
                    <button
                      key={text}
                      type="button"
                      onClick={() => void send(text)}
                      className="group flex items-start gap-3 rounded-xl p-3 ring-1 ring-border/60 transition hover:bg-surface-2/60 hover:ring-border"
                    >
                      <Icon className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
                      <span>
                        <span className="block text-[11px] font-medium tracking-wide text-muted uppercase">{tag}</span>
                        <span className="mt-0.5 block text-sm">{text}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m, i) =>
                m.role === "user" ? (
                  <div key={m.id} className="flex justify-end animate-fade-in">
                    <p className="max-w-[85%] rounded-2xl rounded-br-md bg-accent/15 px-4 py-2.5 text-sm break-words whitespace-pre-wrap">{m.content}</p>
                  </div>
                ) : (
                  <div key={m.id} className="flex gap-3 animate-fade-in">
                    <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-linear-to-br from-primary to-accent text-primary-foreground">
                      <Sparkles className="size-3.5" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1 space-y-2">
                      {m.content ? <Markdown text={m.content} sources={m.citations} /> : <ThinkingSteps />}
                      {!m.pending && m.content && (
                        <div className="flex flex-wrap items-start gap-1">
                          <CopyButton text={textForCopy(m.content)} />
                          <div className="min-w-0 flex-1">
                            <FeedbackButtons
                              surface="assistente"
                              messageKey={m.id}
                              question={messages.slice(0, i).findLast((x) => x.role === "user")?.content}
                              answer={m.content}
                              sources={m.citations}
                            />
                          </div>
                        </div>
                      )}
                      {!m.pending && <SourcesList sources={m.citations} />}
                    </div>
                  </div>
                ),
              )
            )}
            {error && (
              <p role="alert" className="rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm text-danger">
                {error}
              </p>
            )}
            <div ref={bottomRef} />
          </div>
        </div>

        {/* Entrada */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send(input);
          }}
          className="px-4 pt-2 pb-3"
        >
          <div className="mx-auto max-w-3xl">
            <div className="flex items-end gap-2 rounded-2xl bg-surface-2/50 p-2 ring-1 ring-border/70 transition focus-within:ring-2 focus-within:ring-accent">
              <label htmlFor="assistant-input" className="sr-only">
                Pergunta
              </label>
              <textarea
                ref={inputRef}
                id="assistant-input"
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  if (!e.target.value) {
                    setPasteNotice(null);
                    setPastedLargeLog(false);
                  }
                }}
                onPaste={(e) => {
                  // Stack trace grande: condensa o trecho colado em vez de deixar passar do limite (e perder a causa).
                  const pasted = e.clipboardData.getData("text");
                  const el = e.currentTarget;
                  const before = input.slice(0, el.selectionStart);
                  const after = input.slice(el.selectionEnd);
                  if (looksLikeLargeLog(pasted)) setPastedLargeLog(true);
                  if (before.length + pasted.length + after.length <= MAX_CHARS || !hasStackFrames(pasted)) return;
                  const c = condenseStackTrace(pasted, MAX_CHARS - before.length - after.length);
                  if (c.removedLines === 0) return;
                  e.preventDefault();
                  setInput(before + c.text + after);
                  setPasteNotice(
                    `Stack trace condensado: ${c.removedLines} linhas do servidor de aplicação (JBoss, Undertow, reflexão) foram omitidas. Ficaram o erro, ${c.causes === 1 ? "a linha Caused by" : `as ${c.causes} linhas Caused by`} e as linhas do Fluig e dos seus scripts.`,
                  );
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void send(input);
                  }
                }}
                rows={1}
                placeholder="Pergunte sobre APIs, métodos, erros ou peça um exemplo de código…"
                className="max-h-48 min-h-10 flex-1 resize-none bg-transparent px-2 py-2 text-sm field-sizing-content placeholder:text-muted focus:outline-none"
              />
              {streaming ? (
                <button
                  type="button"
                  onClick={stop}
                  aria-label="Parar resposta"
                  className="grid size-9 shrink-0 place-items-center rounded-xl bg-surface-2 text-foreground transition active:scale-95 hover:bg-border/70"
                >
                  <Square className="size-4" aria-hidden />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim() || overLimit}
                  aria-label="Enviar pergunta"
                  className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground transition active:scale-95 hover:opacity-90 disabled:opacity-40"
                >
                  <ArrowUp className="size-4" aria-hidden />
                </button>
              )}
            </div>
            {overLimit && (
              <p role="alert" className="mt-2 rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">
                A pergunta tem {input.length.toLocaleString("pt-BR")} caracteres e o limite é {MAX_CHARS.toLocaleString("pt-BR")}. Nada foi
                cortado: remova parte do texto antes de enviar. Em stack trace, mantenha a primeira linha do erro e as linhas{" "}
                <code>Caused by:</code>, que trazem a causa.
              </p>
            )}
            {pasteNotice && !overLimit && (
              <p role="status" className="mt-2 flex items-start gap-2 rounded-lg bg-surface-2 px-3 py-2 text-xs">
                <Check className="mt-0.5 size-3.5 shrink-0 text-accent" aria-hidden />
                <span>{pasteNotice}</span>
              </p>
            )}
            {(pastedLargeLog || looksLikeLargeLog(input)) && (
              <p role="status" className="mt-2 flex items-start gap-2 rounded-lg bg-accent/10 px-3 py-2 text-xs">
                <FileSearch className="mt-0.5 size-3.5 shrink-0 text-accent" aria-hidden />
                <span>
                  Isso parece um trecho grande de log. Para analisar o log inteiro (reinícios, lentidão, busca no arquivo e casos
                  resolvidos parecidos), use{" "}
                  <Link href="/analise?aba=logs" className="font-medium text-accent hover:underline">
                    Análises › Logs
                  </Link>
                  : o arquivo é lido no seu navegador e não sai dele. Aqui, envie só a linha do erro e o stack trace.
                </span>
              </p>
            )}
            <p className="mt-1.5 flex flex-wrap justify-between gap-x-3 px-1 text-[11px] text-muted">
              <span>Enter envia · Shift+Enter quebra a linha · O assistente pode errar: confira as fontes.</span>
              {input.length > MAX_CHARS - 500 && <span className={cn("tabular-nums", overLimit && "font-medium text-danger")}>{input.length}/{MAX_CHARS}</span>}
            </p>
          </div>
        </form>
      </section>
    </div>
  );
}
