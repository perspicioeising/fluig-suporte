"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FileSearchBar, hitToEvent, useFileSearch } from "./full-file-search";
import type { SearchSpec } from "../../full-search";
import { Check, ChevronLeft, ChevronRight, ClipboardList, Copy, Layers, List, Rows3, Search, SearchX, X } from "lucide-react";
import { Panel } from "@/components/ui/panel";
import { cn } from "@/lib/utils";
import { signatureOf, type TimelineBucket } from "../../log-analysis";
import type { LogEvent, LogLevel } from "../../log-parser";
import type { AnalysisResult } from "../../stream-reader";
import { formatLogTime } from "../../format";
import { readEventAt, readLineRange, type LineContext } from "../../context-reader";
import type { LineIndex } from "../../line-index";
import { LEVEL_STYLE } from "./log-styles";

/** Pedido de foco vindo de fora (ex.: citação da IA): abre o evento da linha indicada. */
export type FocusRequest = { line: number; nonce: number } | null;
/** Pedido externo de filtro por nível (usado pelos KPIs do resumo). */
export type PresetRequest = { mode: "todos" | "erros" | "avisos"; term?: string; nonce: number } | null;

/**
 * Nível. Sem busca, "todos" é a lista de erros e avisos guardados pela análise; "info" lê o arquivo.
 * Com busca, a lista vem do arquivo inteiro e o nível filtra o resultado.
 */
type Mode = "todos" | "erros" | "avisos" | "info";
const MODES: Mode[] = ["todos", "erros", "avisos", "info"];
const levelInMode = (m: Mode, level: LogLevel | null) =>
  m === "todos" || (m === "erros" ? level === "ERROR" || level === "FATAL" : m === "avisos" ? level === "WARN" : level === "INFO" || level === "DEBUG" || level === "TRACE");
type Range = [number, number] | null;

type Row = {
  key: string;
  level: LogLevel;
  epochMs: number;
  line: number;
  category: string;
  message: string;
  /** Total real (arquivo inteiro, ou do período selecionado) quando agrupado; 1 no modo plano. */
  count: number;
  /** True quando o número vem só das amostras retidas (ex.: com busca por texto). */
  approx?: boolean;
  /** True quando as amostras do padrão estão fora do período selecionado. */
  outside?: boolean;
  /** Eventos retidos deste padrão (detalhe completo). */
  events: LogEvent[];
  /** Linha vinda da busca no arquivo inteiro: o evento é lido do arquivo ao abrir. */
  fromFile?: boolean;
  /** Busca no arquivo: as primeiras linhas do padrão (navegar entre ocorrências). */
  fileLines?: number[];
};

const ROW_H = 46;
const LIST_H = 468;
const MAX_FACETS = 8;
const MAX_OCCURRENCES = 60;
/** Ocorrências lidas do arquivo mantidas em memória durante a navegação. */
const MAX_LOADED = 300;
/** Linhas por página na lista de todas as ocorrências. */
const OCCURRENCES_PAGE = 100;

const LEVEL_RANK: Record<LogLevel, number> = { FATAL: 0, ERROR: 1, WARN: 2, INFO: 3, DEBUG: 4, TRACE: 5 };

const isEditable = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));

const shortCategory = (c: string) => c.split(".").slice(-2).join(".") || c;

/* --------------------------------- histograma --------------------------------- */

/**
 * Volume de erros e avisos por janela, colorido por nível. Arraste para selecionar um período
 * (vale para a lista abaixo); clique em uma barra para isolar a janela.
 */
function VolumeHistogram({
  buckets,
  bucketMs,
  range,
  onChange,
  restarts,
}: {
  buckets: TimelineBucket[];
  bucketMs: number;
  range: Range;
  onChange: (r: Range) => void;
  restarts: number[];
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ a: number; b: number } | null>(null);
  const n = buckets.length;
  const max = Math.max(1, ...buckets.map((b) => b.errors + b.warns));

  const indexAt = (clientX: number) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return 0;
    return Math.min(n - 1, Math.max(0, Math.floor(((clientX - rect.left) / rect.width) * n)));
  };

  // Seleção visível: arrastando agora ou o período já aplicado.
  let selLo = -1;
  let selHi = -1;
  if (drag) {
    selLo = Math.min(drag.a, drag.b);
    selHi = Math.max(drag.a, drag.b);
  } else if (range) {
    selLo = buckets.findIndex((b) => b.startEpochMs + bucketMs > range[0]);
    const last = buckets.map((b) => b.startEpochMs < range[1]).lastIndexOf(true);
    selHi = last;
  }
  const hasSel = selLo >= 0 && selHi >= selLo;

  return (
    <div className="space-y-1.5">
      <div
        ref={ref}
        role="group"
        aria-label="Volume de erros e avisos por janela de tempo. Arraste para selecionar um período."
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          const i = indexAt(e.clientX);
          setDrag({ a: i, b: i });
        }}
        onPointerMove={(e) => drag && setDrag({ a: drag.a, b: indexAt(e.clientX) })}
        onPointerUp={() => {
          if (!drag) return;
          const lo = Math.min(drag.a, drag.b);
          const hi = Math.max(drag.a, drag.b);
          onChange([buckets[lo].startEpochMs, buckets[hi].startEpochMs + bucketMs]);
          setDrag(null);
        }}
        className="relative flex h-24 cursor-crosshair touch-none items-end gap-px overflow-hidden rounded-lg bg-surface-2 p-1 select-none"
      >
        {buckets.map((b) => {
          const h = (v: number) => `${Math.max(v > 0 ? 8 : 0, (v / max) * 100)}%`;
          return (
            <div
              key={b.startEpochMs}
              className="flex h-full min-w-[2px] flex-1 flex-col justify-end"
              title={`${formatLogTime(b.startEpochMs)} — ${b.errors} erro(s), ${b.warns} aviso(s)`}
            >
              <div className="w-full bg-warning" style={{ height: h(b.warns) }} />
              <div className="w-full bg-danger" style={{ height: h(b.errors) }} />
            </div>
          );
        })}
        {restarts.map((t) => {
          const first = buckets[0].startEpochMs;
          const total = n * bucketMs;
          const pos = ((t - first) / total) * 100;
          if (pos < 0 || pos > 100) return null;
          return (
            <div
              key={t}
              aria-hidden
              title={`Reinício às ${formatLogTime(t)}`}
              className="pointer-events-none absolute inset-y-0 w-px bg-accent"
              style={{ left: `${pos}%` }}
            >
              <span className="absolute -top-0.5 -left-1 size-2 rotate-45 bg-accent" />
            </div>
          );
        })}
        {hasSel && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-y-0 rounded-sm border-x border-accent bg-accent/15"
            style={{ left: `${(selLo / n) * 100}%`, width: `${((selHi - selLo + 1) / n) * 100}%` }}
          />
        )}
      </div>
      <div className="flex items-center justify-between text-[11px] text-muted">
        <span>{formatLogTime(buckets[0].startEpochMs, false)}</span>
        <span className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1"><span className="size-2 rounded-sm bg-danger" aria-hidden />erros</span>
          <span className="inline-flex items-center gap-1"><span className="size-2 rounded-sm bg-warning" aria-hidden />avisos</span>
          {restarts.length > 0 && <span className="inline-flex items-center gap-1"><span className="size-2 rotate-45 bg-accent" aria-hidden />reinícios</span>}
        </span>
        <span>{formatLogTime(buckets[n - 1].startEpochMs + bucketMs, false)}</span>
      </div>
    </div>
  );
}

/* ----------------------------------- detalhe ----------------------------------- */

/** Texto pronto para colar em um ticket: identificação, mensagem, stack trace (limitado) e contexto. */
function buildTicketText(event: LogEvent, row: Row, fileName: string, context: LineContext | null): string {
  const L: string[] = [];
  L.push(`**${event.rawLevel ?? event.level}** em \`${event.category || "—"}\` (linha ${event.line} de ${fileName})`);
  L.push(`Horário: ${event.timestamp}${row.count > 1 ? ` · ${row.count.toLocaleString("pt-BR")} ocorrências deste padrão` : ""}`);
  L.push("", event.message);
  if (event.detail) {
    const lines = event.detail.split("\n");
    L.push("", "Stack trace:", "```", ...lines.slice(0, 40), ...(lines.length > 40 ? [`… (+${lines.length - 40} linhas)`] : []), "```");
  }
  if (context) {
    L.push("", "Contexto no log:", "```", ...context.lines.map((l, i) => `${context.startLine + i}: ${l}`), "```");
  }
  return L.join("\n");
}

const CONTEXT_BEFORE = 8;
const CONTEXT_AFTER = 8;

function DetailPanel({
  row,
  event,
  file,
  fileName,
  lineIndex,
  allLines,
  loadingLine,
  loadError,
  onPick,
  onClose,
  onFilterCategory,
  onRequestFile,
}: {
  row: Row;
  event: LogEvent;
  file: File | null;
  fileName: string;
  lineIndex: LineIndex | null;
  /** Linhas de todas as ocorrências deste padrão no arquivo (null em análises antigas). */
  allLines: number[] | null;
  loadingLine: number | null;
  loadError: string | null;
  onPick: (line: number) => void;
  onClose: () => void;
  onRequestFile?: () => void;
  onFilterCategory: (c: string) => void;
}) {
  const [copied, setCopied] = useState<"raw" | "ticket" | null>(null);
  const [context, setContext] = useState<LineContext | null>(null);
  const [ctxState, setCtxState] = useState<"idle" | "loading" | "error">("idle");

  async function copy(kind: "raw" | "ticket") {
    const text =
      kind === "raw"
        ? `${event.timestamp} ${event.rawLevel ?? event.level} [${event.category}] ${event.message}${event.detail ? `\n${event.detail}` : ""}`
        : buildTicketText(event, row, fileName, context);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      setTimeout(() => setCopied(null), 1400);
    } catch {
      /* sem permissão de clipboard: o texto continua selecionável */
    }
  }

  async function loadContext() {
    if (!file) return;
    setCtxState("loading");
    try {
      const extra = event.detail ? event.detail.split("\n").length : 0;
      const from = Math.max(1, event.line - CONTEXT_BEFORE);
      setContext(await readLineRange(file, from, event.line + extra + CONTEXT_AFTER, undefined, lineIndex));
      setCtxState("idle");
    } catch {
      setCtxState("error");
    }
  }
  const eventEnd = event.line + (event.detail ? event.detail.split("\n").length : 0);

  const others = row.events.slice(0, MAX_OCCURRENCES);
  // Posição desta ocorrência entre todas do padrão, e a página da lista que a contém.
  const pos = allLines ? indexOfLine(allLines, event.line) : -1;
  const [page, setPage] = useState(() => Math.max(0, Math.floor(pos / OCCURRENCES_PAGE)));
  const pages = allLines ? Math.ceil(allLines.length / OCCURRENCES_PAGE) : 0;
  const pageLines = allLines ? allLines.slice(page * OCCURRENCES_PAGE, (page + 1) * OCCURRENCES_PAGE) : [];
  const retainedLines = new Set(row.events.map((e) => e.line));

  return (
    <aside
      aria-label="Detalhe do evento"
      className="flex min-w-0 flex-col gap-3 self-start rounded-xl border border-border bg-surface-2/60 p-3 animate-slide-in-right @2xl/main:sticky @2xl/main:top-4 @2xl/main:max-h-[calc(100dvh-2rem)] @2xl/main:overflow-y-auto"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span
            className={cn("font-mono font-semibold", LEVEL_STYLE[event.level])}
            title={event.rawLevel ? `No arquivo: ${event.rawLevel} (tratado como ${event.level})` : undefined}
          >
            {event.rawLevel ?? event.level}
          </span>
          <span className="text-muted">{formatLogTime(event.epochMs)}</span>
          <span className="text-muted">· linha {event.line}</span>
        </div>
        <button type="button" onClick={onClose} aria-label="Fechar detalhe (Esc)" className="rounded-md p-1 text-muted transition-colors hover:bg-surface hover:text-foreground">
          <X className="size-4" aria-hidden />
        </button>
      </div>

      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
        <dt className="text-muted">Categoria</dt>
        <dd className="truncate font-mono" title={event.category}>{event.category || "—"}</dd>
        <dt className="text-muted">Thread</dt>
        <dd className="truncate font-mono" title={event.thread}>{event.thread || "—"}</dd>
        {row.count > 1 && (
          <>
            <dt className="text-muted">Ocorrências</dt>
            <dd className="tabular-nums">{row.count.toLocaleString("pt-BR")}× neste padrão</dd>
          </>
        )}
      </dl>

      <ClampedMessage key={event.line} text={event.message} />

      {event.detail ? (
        <pre className="max-h-72 overflow-auto rounded-lg bg-background p-2.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-foreground/90">
          {event.detail}
        </pre>
      ) : (
        <p className="text-xs text-muted">Este evento não tem stack trace.</p>
      )}

      {context && (
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted">Contexto no arquivo (linhas {context.startLine}–{context.startLine + context.lines.length - 1})</p>
          <pre className="max-h-64 overflow-auto rounded-lg bg-background p-2.5 font-mono text-[11px] leading-relaxed">
            {context.lines.map((l, i) => {
              const n = context.startLine + i;
              const inEvent = n >= event.line && n <= eventEnd;
              return (
                <span key={n} className={cn("block whitespace-pre-wrap", inEvent ? "bg-accent/10 text-foreground" : "text-muted")}>
                  <span className="mr-2 inline-block w-14 text-right tabular-nums opacity-60 select-none">{n}</span>
                  {l}
                </span>
              );
            })}
          </pre>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void copy("ticket")}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground transition active:scale-[0.98] hover:opacity-90"
        >
          {copied === "ticket" ? <Check className="size-3.5" aria-hidden /> : <ClipboardList className="size-3.5" aria-hidden />}
          {copied === "ticket" ? "Copiado" : "Copiar para ticket"}
        </button>
        <button
          type="button"
          onClick={() => void copy("raw")}
          className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-surface-2 px-3 text-xs font-medium text-foreground transition active:scale-[0.98] hover:bg-border/70 disabled:pointer-events-none disabled:opacity-50"
        >
          {copied === "raw" ? <Check className="size-3.5 text-success" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
          {copied === "raw" ? "Copiado" : "Copiar bruto"}
        </button>
        {!context && (
          <button
            type="button"
            onClick={() => (file ? void loadContext() : onRequestFile?.())}
            disabled={ctxState === "loading" || (!file && !onRequestFile)}
            title={
              file
                ? "Lê as linhas antes e depois direto do arquivo, no navegador"
                : "A análise foi restaurada sem o arquivo: o Fluig Hubble pede o arquivo analisado para ler as linhas ao redor"
            }
            className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-surface-2 px-3 text-xs font-medium text-foreground transition active:scale-[0.98] hover:bg-border/70 disabled:pointer-events-none disabled:opacity-50"
          >
            <Rows3 className="size-3.5" aria-hidden />
            {ctxState === "loading" ? "Lendo…" : "Ver contexto"}
          </button>
        )}
        {event.category && (
          <button
            type="button"
            onClick={() => onFilterCategory(event.category)}
            className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-surface-2 px-3 text-xs font-medium text-foreground transition active:scale-[0.98] hover:bg-border/70 disabled:pointer-events-none disabled:opacity-50"
          >
            Filtrar por esta categoria
          </button>
        )}
      </div>

      {ctxState === "error" && <p className="text-xs text-danger">Não foi possível ler o arquivo. Selecione-o novamente.</p>}
      {!file && !context && allLines && allLines.length > 1 && (
        <p className="text-[11px] text-muted">
          Ocorrências fora da amostra guardada precisam do arquivo analisado.{" "}
          {onRequestFile && (
            <button type="button" onClick={onRequestFile} className="text-accent hover:underline">
              Abrir o arquivo
            </button>
          )}
        </p>
      )}
      {loadError && <p role="alert" className="text-xs text-danger">{loadError}</p>}

      {/* Todas as ocorrências do padrão (não só a amostra retida): lidas do arquivo ao abrir. */}
      {allLines && allLines.length > 1 && pos >= 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-muted">
              Ocorrência <span className="tabular-nums text-foreground">{(pos + 1).toLocaleString("pt-BR")}</span> de{" "}
              <span className="tabular-nums">{allLines.length.toLocaleString("pt-BR")}</span>
            </p>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => onPick(allLines[pos - 1])}
                disabled={pos === 0 || loadingLine !== null || (!file && !retainedLines.has(allLines[pos - 1]))}
                className="inline-flex h-7 items-center gap-1 rounded-md bg-surface-2 px-2 text-xs hover:bg-border/70 disabled:pointer-events-none disabled:opacity-40"
              >
                <ChevronLeft className="size-3.5" aria-hidden />
                Anterior
              </button>
              <button
                type="button"
                onClick={() => onPick(allLines[pos + 1])}
                disabled={pos === allLines.length - 1 || loadingLine !== null || (!file && !retainedLines.has(allLines[pos + 1]))}
                className="inline-flex h-7 items-center gap-1 rounded-md bg-surface-2 px-2 text-xs hover:bg-border/70 disabled:pointer-events-none disabled:opacity-40"
              >
                Próxima
                <ChevronRight className="size-3.5" aria-hidden />
              </button>
            </div>
          </div>
          <ul className="max-h-40 space-y-0.5 overflow-auto text-xs" aria-label="Todas as ocorrências deste padrão">
            {pageLines.map((l) => {
              const available = !!file || retainedLines.has(l);
              return (
                <li key={l}>
                  <button
                    type="button"
                    onClick={() => onPick(l)}
                    disabled={!available || loadingLine !== null}
                    className={cn(
                      "flex w-full items-center gap-2 rounded px-2 py-1 text-left transition-colors hover:bg-surface disabled:pointer-events-none disabled:opacity-50",
                      l === event.line && "bg-surface font-medium",
                    )}
                  >
                    <span className="tabular-nums text-muted">linha {l.toLocaleString("pt-BR")}</span>
                    {loadingLine === l && <span className="text-muted">lendo…</span>}
                  </button>
                </li>
              );
            })}
          </ul>
          {pages > 1 && (
            <div className="flex items-center justify-between text-xs text-muted">
              <button type="button" onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0} className="hover:text-foreground disabled:opacity-40">
                ← {OCCURRENCES_PAGE} anteriores
              </button>
              <span className="tabular-nums">
                página {page + 1} de {pages.toLocaleString("pt-BR")}
              </span>
              <button type="button" onClick={() => setPage((p) => Math.min(pages - 1, p + 1))} disabled={page >= pages - 1} className="hover:text-foreground disabled:opacity-40">
                próximas {OCCURRENCES_PAGE} →
              </button>
            </div>
          )}
        </div>
      )}

      {!allLines && others.length > 1 && (
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted">Outras ocorrências retidas ({row.events.length})</p>
          <ul className="max-h-32 space-y-0.5 overflow-auto text-xs">
            {others.map((o) => (
              <li key={o.line}>
                <button
                  type="button"
                  onClick={() => onPick(o.line)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded px-2 py-1 text-left transition-colors hover:bg-surface",
                    o.line === event.line && "bg-surface font-medium",
                  )}
                >
                  <span className="font-mono tabular-nums text-muted">{formatLogTime(o.epochMs)}</span>
                  <span className="text-muted">linha {o.line}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </aside>
  );
}

/* ---------------------------------- explorador ---------------------------------- */

/**
 * Explorador dos erros e avisos retidos (até os primeiros 5.000, com stack trace). Agrupa por padrão
 * (1.243 linhas iguais viram uma só com a contagem real do arquivo), filtra por nível, período,
 * categoria e texto, e abre o detalhe num painel lateral. Atalhos: / busca, j/k navega, Enter abre,
 * e alterna só erros, g alterna agrupar, Esc fecha.
 */
export function EventsExplorer({
  result,
  focus,
  preset = null,
  file = null,
  onRequestFile,
}: {
  result: AnalysisResult;
  focus: FocusRequest;
  preset?: PresetRequest;
  /** Arquivo desta sessão (permite ler as linhas ao redor do evento). Null quando a análise foi restaurada. */
  file?: File | null;
  /** Pede o arquivo analisado quando falta (só no momento em que ele é necessário). */
  onRequestFile?: () => void;
}) {
  const { keptErrorEvents: events, truncatedEvents } = result;
  const groupBuckets = result.summary.groupBuckets;
  const { timeline, bucketMs, errorGroups } = result.summary;

  const [term, setTerm] = useState("");
  const [mode, setMode] = useState<Mode>("todos");
  const [category, setCategory] = useState<string | null>(null);
  const [range, setRange] = useState<Range>(null);
  const [grouped, setGrouped] = useState(true);
  const [sel, setSel] = useState<{ key: string; line: number } | null>(null);
  // Ocorrências fora da amostra retida, lidas do arquivo sob demanda (linha -> evento).
  const [loaded, setLoaded] = useState<Map<number, LogEvent>>(() => new Map());
  const [loadingLine, setLoadingLine] = useState<number | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const lineIndex = file && file.size === result.fileSize ? (result.lineIndex ?? null) : null;
  const [scrollTop, setScrollTop] = useState(0);
  const [scrollTo, setScrollTo] = useState<{ index: number; nonce: number } | null>(null);
  const [seenNonce, setSeenNonce] = useState(0);
  const [seenPreset, setSeenPreset] = useState(0);

  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const query = term.trim().toLowerCase();
  const termActive = query.length >= 2;

  // Busca no arquivo inteiro: o termo digitado, ou todos os eventos INFO (o que a análise não guarda).
  const fileSpec: SearchSpec | null = termActive ? { kind: "texto", text: term.trim() } : mode === "info" ? { kind: "nivel", level: "INFO" } : null;
  const fileSearch = useFileSearch(file, lineIndex, fileSpec);
  const fileResult = fileSearch.state.status === "done" ? fileSearch.state.result : null;
  const fileWhat = termActive ? `“${term.trim()}”` : "INFO";
  const bySig = useMemo(() => {
    const m = new Map<string, LogEvent[]>();
    for (const e of events) {
      const sig = signatureOf(e);
      const list = m.get(sig);
      if (list) list.push(e);
      else m.set(sig, [e]);
    }
    return m;
  }, [events]);
  const totals = useMemo(() => new Map(errorGroups.map((g) => [g.signature, g.count])), [errorGroups]);
  const byLine = useMemo(() => new Map(events.map((e) => [e.line, e])), [events]);

  // Eventos depois dos filtros, exceto categoria (para as facetas refletirem o contexto).
  const base = useMemo(() => {
    return events.filter((e) => {
      if (!levelInMode(mode, e.level)) return false;
      if (range && (e.epochMs < range[0] || e.epochMs >= range[1])) return false;
      if (query.length >= 2) {
        const hay = (e.detail ? `${e.message}\n${e.detail}` : e.message).toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }, [events, mode, range, query]);

  const facets = useMemo(() => {
    if (fileResult) return Object.entries(fileResult.byCategory).sort((a, b) => b[1] - a[1]).slice(0, MAX_FACETS);
    const counts = new Map<string, number>();
    for (const e of base) if (e.category) counts.set(e.category, (counts.get(e.category) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, MAX_FACETS);
  }, [base, fileResult]);

  // Lista vinda do arquivo inteiro: padrões (agrupado, sem período) ou as linhas, com os filtros da tela.
  const fileRows: Row[] | null = useMemo(() => {
    if (!fileResult) return null;
    const okCat = (c: string | null) => !category || c === category;
    if (grouped && !range) {
      return fileResult.groups
        .filter((g) => levelInMode(mode, g.level) && okCat(g.category))
        .map((g) => {
          const e = hitToEvent(g.first);
          return {
            key: `f:${g.signature}`,
            level: e.level,
            epochMs: g.lastEpochMs ?? e.epochMs,
            line: g.first.line,
            category: e.category,
            message: e.message,
            count: g.count,
            events: [e],
            fromFile: true,
            fileLines: g.lines,
          };
        })
        .sort((a, b) => b.count - a.count || LEVEL_RANK[a.level] - LEVEL_RANK[b.level]);
    }
    return [...fileResult.hits, ...fileResult.tail]
      .filter((h) => levelInMode(mode, h.level) && okCat(h.category) && (!range || (h.epochMs !== null && h.epochMs >= range[0] && h.epochMs < range[1])))
      .map((h) => {
        const e = hitToEvent(h);
        return { key: `f${h.line}`, level: e.level, epochMs: e.epochMs, line: h.line, category: e.category, message: e.message, count: 1, events: [e], fromFile: true };
      });
  }, [fileResult, grouped, range, mode, category]);

  const filtered = useMemo(() => (category ? base.filter((e) => e.category === category) : base), [base, category]);

  const retainedRows: Row[] = useMemo(() => {
    if (!grouped) {
      return filtered.map((e) => ({
        key: `l${e.line}`,
        level: e.level,
        epochMs: e.epochMs,
        line: e.line,
        category: e.category,
        message: e.message,
        count: 1,
        events: [e],
      }));
    }
    const groups = new Map<string, Row>();
    for (const e of filtered) {
      const sig = signatureOf(e);
      const g = groups.get(sig);
      if (g) {
        g.events.push(e);
        g.epochMs = Math.max(g.epochMs, e.epochMs);
        if (LEVEL_RANK[e.level] < LEVEL_RANK[g.level]) g.level = e.level;
      } else {
        groups.set(sig, { key: sig, level: e.level, epochMs: e.epochMs, line: e.line, category: e.category, message: e.message, count: 0, events: [e] });
      }
    }

    // Quanto o padrão ocorreu de fato: arquivo inteiro, ou só o período selecionado (contagem exata por janela).
    const countFor = (sig: string, retained: number): { n: number; approx: boolean } => {
      if (termActive) return { n: retained, approx: true };
      if (range) {
        const gb = groupBuckets?.[sig];
        if (!gb) return { n: retained, approx: true };
        let n = 0;
        for (const [start, c] of Object.entries(gb)) {
          const t = Number(start);
          if (t >= range[0] && t < range[1]) n += c;
        }
        return { n, approx: false };
      }
      return { n: Math.max(retained, totals.get(sig) ?? 0), approx: false };
    };

    const out: Row[] = [...groups.values()].map((g) => {
      const c = countFor(g.key, g.events.length);
      return { ...g, count: c.n, approx: c.approx };
    });

    // Com período selecionado, um padrão pode ter ocorrido ali sem que suas amostras (primeiras e
    // últimas do arquivo) caiam no período: inclui com as amostras disponíveis, marcado como tal.
    if (range && !termActive && groupBuckets) {
      for (const g of errorGroups) {
        if (groups.has(g.signature)) continue;
        if (!levelInMode(mode, g.level)) continue;
        if (category && g.category !== category) continue;
        const n = countFor(g.signature, 0).n;
        const samples = bySig.get(g.signature);
        if (n <= 0 || !samples || samples.length === 0) continue;
        out.push({
          key: g.signature,
          level: g.level,
          epochMs: samples[samples.length - 1].epochMs,
          line: samples[0].line,
          category: g.category,
          message: samples[0].message,
          count: n,
          outside: true,
          events: samples,
        });
      }
    }

    return out.sort((a, b) => b.count - a.count || LEVEL_RANK[a.level] - LEVEL_RANK[b.level]);
  }, [filtered, grouped, totals, range, termActive, groupBuckets, errorGroups, bySig, mode, category]);

  const rows = fileRows ?? retainedRows;

  // Filtro de nível pedido pelos KPIs.
  if (preset && preset.nonce !== seenPreset) {
    setSeenPreset(preset.nonce);
    setMode(preset.mode);
    setTerm(preset.term ?? "");
    setCategory(null);
    setRange(null);
    setSel(null);
  }

  // Foco vindo de fora (citação da IA): limpa filtros, seleciona e rola até a linha.
  if (focus && focus.nonce !== seenNonce && byLine.has(focus.line)) {
    setSeenNonce(focus.nonce);
    setTerm("");
    setMode("todos");
    setCategory(null);
    setRange(null);
    setGrouped(false);
    const idx = events.findIndex((e) => e.line === focus.line);
    setSel({ key: `l${focus.line}`, line: focus.line });
    setScrollTo({ index: idx, nonce: focus.nonce });
  }

  // Linha citada pela IA que não está entre os erros guardados (ex.: INFO achado na busca do
  // arquivo inteiro): lê o evento do arquivo e abre no detalhe.
  const pendingFocus = focus && focus.nonce !== seenNonce && !byLine.has(focus.line) && file ? focus : null;
  useEffect(() => {
    if (!pendingFocus) return;
    const t = setTimeout(() => {
      setSeenNonce(pendingFocus.nonce);
      void openOccurrence(`f${pendingFocus.line}`, pendingFocus.line);
    }, 0);
    return () => clearTimeout(t);
    // openOccurrence muda a cada render; o gatilho é só o pedido de foco.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingFocus?.nonce]);

  useEffect(() => {
    if (!scrollTo || !listRef.current) return;
    listRef.current.scrollTop = Math.max(0, scrollTo.index * ROW_H - LIST_H / 2);
  }, [scrollTo]);

  // Atalhos globais: "/" foca a busca; "e" alterna só erros; "g" alterna agrupar; Esc fecha o detalhe.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "/" && !isEditable(e.target)) {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === "e" && !isEditable(e.target)) {
        setMode((m) => (m === "erros" ? "todos" : "erros"));
      } else if (e.key === "g" && !isEditable(e.target)) {
        setGrouped((v) => !v);
      } else if (e.key === "Escape") {
        setSel(null);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const selectedEvent = sel ? (byLine.get(sel.line) ?? loaded.get(sel.line)) : undefined;
  const selectedRow = sel
    ? (rows.find((r) => r.key === sel.key) ?? rowFromLine(sel.line, byLine) ?? (selectedEvent ? toRow(selectedEvent) : null))
    : null;

  /** Abre a ocorrência da linha: da amostra retida, ou lida do arquivo pelo índice. */
  async function openOccurrence(key: string, line: number) {
    setLoadError(null);
    if (byLine.has(line) || loaded.has(line)) {
      setSel({ key, line });
      return;
    }
    if (!file) return;
    setLoadingLine(line);
    try {
      const event = await readEventAt(file, line, lineIndex);
      if (!event) {
        setLoadError(`A linha ${line.toLocaleString("pt-BR")} não começa um evento: o arquivo aberto parece diferente do analisado.`);
        return;
      }
      setLoaded((prev) => {
        const next = new Map(prev);
        // Teto simples para não acumular sem limite numa navegação longa.
        if (next.size >= MAX_LOADED) next.delete(next.keys().next().value as number);
        next.set(line, event);
        return next;
      });
      setSel({ key, line });
    } catch {
      setLoadError("Não foi possível ler o arquivo. Selecione-o novamente.");
    } finally {
      setLoadingLine(null);
    }
  }

  function move(delta: number) {
    if (rows.length === 0) return;
    const current = sel ? rows.findIndex((r) => r.key === sel.key) : -1;
    const next = Math.min(rows.length - 1, Math.max(0, current + delta));
    const row = rows[next];
    if (row.fromFile) void openOccurrence(row.key, row.line);
    else setSel({ key: row.key, line: row.events[0].line });
    const el = listRef.current;
    if (el) {
      if (next * ROW_H < el.scrollTop) el.scrollTop = next * ROW_H;
      else if ((next + 1) * ROW_H > el.scrollTop + LIST_H) el.scrollTop = (next + 1) * ROW_H - LIST_H;
    }
  }

  function clearFilters() {
    setTerm("");
    setMode("todos");
    setCategory(null);
    setRange(null);
  }

  const rowsTotal = useMemo(() => rows.reduce((a, r) => a + r.count, 0), [rows]);
  const activeFilters = (query.length >= 2 ? 1 : 0) + (mode !== "todos" ? 1 : 0) + (category ? 1 : 0) + (range ? 1 : 0);
  const start = Math.max(0, Math.floor(scrollTop / ROW_H) - 4);
  const end = Math.min(rows.length, Math.ceil((scrollTop + LIST_H) / ROW_H) + 4);

  // Contagens reais: do resultado da busca no arquivo, ou do resumo da análise (arquivo inteiro).
  const levelCounts = result.summary.counts;
  const countOf = (m: Mode): number => {
    if (fileResult && termActive) {
      const b = fileResult.byLevel;
      if (m === "todos") return fileResult.total;
      if (m === "erros") return (b.ERROR ?? 0) + (b.FATAL ?? 0);
      if (m === "avisos") return b.WARN ?? 0;
      return (b.INFO ?? 0) + (b.DEBUG ?? 0) + (b.TRACE ?? 0);
    }
    if (m === "todos") return levelCounts.ERROR + levelCounts.FATAL + levelCounts.WARN;
    if (m === "erros") return levelCounts.ERROR + levelCounts.FATAL;
    if (m === "avisos") return levelCounts.WARN;
    return levelCounts.INFO + levelCounts.DEBUG + levelCounts.TRACE;
  };
  const modeLabel = (m: Mode) => (m === "todos" ? (termActive ? "Todos" : "Erros e avisos") : m === "erros" ? "Erros" : m === "avisos" ? "Avisos" : "Info");

  return (
    <Panel
      title="Explorador de eventos"
      icon={Search}
      aside={
        <div className="inline-flex rounded-lg bg-surface-2 p-0.5 text-xs" role="group" aria-label="Modo de exibição">
          {([
            { id: true, label: "Agrupado", icon: Layers },
            { id: false, label: "Linha a linha", icon: List },
          ] as const).map(({ id, label, icon: Icon }) => (
            <button
              key={label}
              type="button"
              aria-pressed={grouped === id}
              onClick={() => setGrouped(id)}
              className={cn(
                "inline-flex items-center gap-1 rounded px-2 py-1 transition-colors",
                grouped === id ? "bg-primary text-primary-foreground" : "text-muted hover:text-foreground",
              )}
            >
              <Icon className="size-3.5" aria-hidden />
              {label}
            </button>
          ))}
        </div>
      }
    >
      {timeline.length > 0 && <VolumeHistogram buckets={timeline} bucketMs={bucketMs} range={range} onChange={setRange} restarts={result.summary.availability.restarts.map((r) => r.epochMs)} />}

      {/* Filtros */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <input
            ref={searchRef}
            type="search"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            onKeyDown={(e) => {
              // Arquivo grande: a busca no arquivo inteiro roda no Enter.
              if (e.key === "Enter") fileSearch.confirm();
            }}
            placeholder="Buscar em todas as linhas do log (mensagem, stack trace, número)…  ( / )"
            aria-label="Buscar nos eventos"
            className="w-full rounded-lg bg-surface-2 py-2 pr-3 pl-9 text-sm transition-colors placeholder:text-muted hover:border-accent/50"
          />
        </div>
        <div className="inline-flex rounded-lg bg-surface-2 p-0.5 text-xs" role="group" aria-label="Nível">
          {MODES.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => setMode(m)}
              title={m === "info" && !termActive ? "Eventos INFO: lidos do arquivo ao escolher (a análise guarda só erros e avisos)" : undefined}
              className={cn(
                "rounded px-2.5 py-1 transition-colors",
                mode === m ? "bg-primary text-primary-foreground" : "text-muted hover:text-foreground",
              )}
            >
              {modeLabel(m)} <span className="tabular-nums opacity-70">{countOf(m).toLocaleString("pt-BR")}</span>
            </button>
          ))}
        </div>
      </div>

      {(facets.length > 0 || activeFilters > 0) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {range && (
            <button type="button" onClick={() => setRange(null)} className="inline-flex items-center gap-1 rounded-full border border-accent/40 bg-accent/10 px-2.5 py-1 text-xs text-accent">
              {formatLogTime(range[0], false)} → {formatLogTime(range[1], false)}
              <X className="size-3" aria-hidden />
            </button>
          )}
          {category && (
            <button type="button" onClick={() => setCategory(null)} className="inline-flex items-center gap-1 rounded-full border border-accent/40 bg-accent/10 px-2.5 py-1 font-mono text-xs text-accent" title={category}>
              {shortCategory(category)}
              <X className="size-3" aria-hidden />
            </button>
          )}
          {!category &&
            facets.map(([c, n]) => (
              <button
                key={c}
                type="button"
                onClick={() => setCategory(c)}
                title={c}
                className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-2.5 py-1 font-mono text-xs text-muted transition-colors hover:border-accent/50 hover:text-foreground"
              >
                {shortCategory(c)}
                <span className="tabular-nums opacity-70">{n}</span>
              </button>
            ))}
          {activeFilters > 0 && (
            <button type="button" onClick={clearFilters} className="ml-auto text-xs text-accent hover:underline">
              Limpar filtros
            </button>
          )}
        </div>
      )}

      <p className="text-xs text-muted">
        {rows.length.toLocaleString("pt-BR")} {grouped ? "padrões" : "eventos"} · atalhos: <kbd className="rounded bg-surface-2 px-1">/</kbd> buscar,{" "}
        <kbd className="rounded bg-surface-2 px-1">j</kbd>/<kbd className="rounded bg-surface-2 px-1">k</kbd> navegar,{" "}
        <kbd className="rounded bg-surface-2 px-1">e</kbd> só erros, <kbd className="rounded bg-surface-2 px-1">g</kbd> agrupar.
        {fileRows
          ? grouped && range
            ? ""
            : grouped
              ? " Padrões e contagens do arquivo inteiro (todos os níveis); o período no histograma mostra as linhas."
              : " Linhas do arquivo inteiro (as primeiras 5.000 e as últimas)."
          : truncatedEvents && " Erros e avisos guardados: o detalhe de cada padrão é uma amostra (primeiras e últimas ocorrências) e as contagens são do arquivo inteiro" + (termActive ? ", exceto com busca (≈) enquanto o arquivo não é lido." : ".")}
      </p>

      {file ? (
        <FileSearchBar state={fileSearch.state} what={fileWhat} file={file} onConfirm={fileSearch.confirm} onCancel={fileSearch.cancel} />
      ) : (
        (termActive || mode === "info") && (
          <p className="flex flex-wrap items-center gap-2 rounded-lg bg-surface-2/60 px-3 py-2 text-xs text-muted">
            A lista tem só os erros e avisos guardados pela análise. Para ver {termActive ? `“${term.trim()}” em todas as linhas` : "os eventos INFO"}, abra o arquivo analisado.
            {onRequestFile && (
              <button type="button" onClick={onRequestFile} className="text-accent hover:underline">
                Abrir o arquivo
              </button>
            )}
          </p>
        )
      )}

      <div className={cn("grid gap-3", selectedRow && selectedEvent && "@2xl/main:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]")}>
        {/* Lista virtualizada */}
        {rows.length === 0 ? (
          <div className="grid place-items-center gap-2 rounded-lg bg-surface-2/50 py-12 text-center">
            <SearchX className="size-6 text-muted" aria-hidden />
            <p className="text-sm font-medium">
              {fileRows ? "Nenhuma linha do arquivo com esses filtros" : fileSpec && file ? "Nenhum erro ou aviso guardado com esse filtro" : "Nenhum evento com esses filtros"}
            </p>
            <p className="max-w-xs text-xs text-muted">
              {fileRows
                ? "Troque o nível, remova a categoria ou o período, ou busque outro termo."
                : fileSpec && file
                  ? "A busca no arquivo inteiro (acima) traz todas as linhas, em todos os níveis."
                  : "Amplie o período no histograma, remova a categoria ou busque outro termo."}
            </p>
            {activeFilters > 0 && (
              <button type="button" onClick={clearFilters} className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-surface-2 px-3 text-xs font-medium text-foreground transition active:scale-[0.98] hover:bg-border/70 disabled:pointer-events-none disabled:opacity-50">
                Limpar filtros
              </button>
            )}
          </div>
        ) : (
          <div
            ref={listRef}
            tabIndex={0}
            role="listbox"
            aria-label="Eventos"
            onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
            onKeyDown={(e) => {
              if (e.key === "j" || e.key === "ArrowDown") {
                e.preventDefault();
                move(1);
              } else if (e.key === "k" || e.key === "ArrowUp") {
                e.preventDefault();
                move(-1);
              } else if (e.key === "Enter" && !sel) {
                move(1);
              }
            }}
            style={{ height: Math.min(LIST_H, rows.length * ROW_H) }}
            className="overflow-y-auto rounded-xl bg-surface shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <div className="relative" style={{ height: rows.length * ROW_H }}>
              {rows.slice(start, end).map((row, i) => {
                const active = sel?.key === row.key;
                return (
                  <button
                    key={row.key}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => (row.fromFile ? void openOccurrence(row.key, row.line) : setSel({ key: row.key, line: row.events[0].line }))}
                    style={{ position: "absolute", top: (start + i) * ROW_H, height: ROW_H, left: 0, right: 0 }}
                    className={cn(
                      "flex items-center gap-3 border-b border-border px-3 text-left transition-colors hover:bg-surface-2",
                      active && "bg-surface-2 shadow-[inset_2px_0_0_var(--accent)]",
                    )}
                  >
                    <span className={cn("w-12 shrink-0 font-mono text-[11px] font-semibold", LEVEL_STYLE[row.level])}>{row.level}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-mono text-xs">{row.message}</span>
                      <span className="block truncate font-mono text-[10px] text-muted">
                        {shortCategory(row.category)} · linha {row.line} · {formatLogTime(row.epochMs)}
                        {row.outside && " · amostra de fora do período"}
                      </span>
                    </span>
                    {row.count > 1 && (
                      <span
                        className="flex w-28 shrink-0 items-center gap-2"
                        title={`${((row.count / rowsTotal) * 100).toFixed(1)}% do total${row.approx ? " · contagem aproximada: só considera as amostras com detalhe" : ""}`}
                      >
                        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                          <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.max(4, (row.count / rowsTotal) * 100)}%` }} />
                        </span>
                        <span className="w-12 text-right text-xs font-medium tabular-nums">
                          {row.approx ? "≈" : ""}{row.count.toLocaleString("pt-BR")}×
                        </span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {selectedRow && selectedEvent && (
          <DetailPanel
            key={selectedEvent.line}
            row={selectedRow}
            event={selectedEvent}
            file={file}
            fileName={result.fileName}
            // O índice só vale para o mesmo arquivo: outro arquivo com o mesmo nome teria outras posições.
            lineIndex={lineIndex}
            allLines={selectedRow.fileLines ?? (selectedRow.fromFile ? null : (result.occurrences?.[signatureOf(selectedEvent)] ?? null))}
            loadingLine={loadingLine}
            loadError={loadError}
            onPick={(line) => sel && void openOccurrence(sel.key, line)}
            onClose={() => setSel(null)}
            onFilterCategory={(c) => setCategory(c)}
            onRequestFile={onRequestFile}
          />
        )}
      </div>
    </Panel>
  );
}

/** Reconstrói uma linha mínima quando o evento aberto saiu da lista por causa de um filtro novo. */
function rowFromLine(line: number, byLine: Map<number, LogEvent>): Row | null {
  const e = byLine.get(line);
  return e ? toRow(e) : null;
}

function toRow(e: LogEvent): Row {
  return { key: `l${e.line}`, level: e.level, epochMs: e.epochMs, line: e.line, category: e.category, message: e.message, count: 1, events: [e] };
}

/** Posição da linha na lista ordenada (busca binária); -1 se não estiver. */
function indexOfLine(lines: number[], line: number): number {
  let lo = 0;
  let hi = lines.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid] === line) return mid;
    if (lines[mid] < line) lo = mid + 1;
    else hi = mid - 1;
  }
  return -1;
}

/**
 * Mensagem do evento limitada a algumas linhas: há mensagens enormes (ex.: o XML inteiro de uma
 * resposta do Solr) que empurravam o detalhe para baixo da página. "Ver tudo" abre o texto completo.
 */
function ClampedMessage({ text }: { text: string }) {
  const [full, setFull] = useState(false);
  const long = text.length > 420;
  return (
    <div className="space-y-1">
      <p className={cn("text-sm break-words", long && !full && "line-clamp-5")}>{text}</p>
      {long && (
        <button type="button" onClick={() => setFull((v) => !v)} className="text-xs font-medium text-accent hover:underline">
          {full ? "Mostrar menos" : `Ver mensagem completa (${text.length.toLocaleString("pt-BR")} caracteres)`}
        </button>
      )}
    </div>
  );
}
