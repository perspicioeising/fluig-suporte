"use client";

import { useMemo, useRef, useState } from "react";
import { ChevronDown, LoaderCircle, ScrollText, Search, TriangleAlert, Upload, X } from "lucide-react";
import { Panel } from "@/components/ui/panel";
import { CopyButton } from "@/components/ui/copy-button";
import { cn } from "@/lib/utils";
import { readLineRange, type LineContext } from "@/modules/support/context-reader";
import { useLogSession } from "@/modules/support/components/log-session";
import { countByKind, coversRequest, matchRetainedEvents, queryFromReport, LOG_OFFSETS, MAX_MATCHES, type LogMatch, type LogMatchKind } from "../log-link";
import { scanLogForRequest } from "../log-link-scan";
import type { RequestReport } from "../request";

const KIND_LABEL: Record<LogMatchKind, string> = {
  solicitacao: "Cita a solicitação",
  processo: "Cita o processo",
  perto: "Erro/aviso perto de movimentação",
};
const LEVEL_TONE: Record<string, string> = { ERROR: "text-danger", FATAL: "text-danger", WARN: "text-warning" };

const logTime = (ts: string | null) => (ts ? ts.replace("T", " ").slice(0, 19) : "—");

type Outcome = { matches: LogMatch[]; truncated: boolean; source: "arquivo" | "guardados" };

function MatchRow({ m, file, canOpen, onOpen }: { m: LogMatch; file: File | null; canOpen: boolean; onOpen: () => void }) {
  const [open, setOpen] = useState(false);
  const [ctx, setCtx] = useState<LineContext | null>(null);
  const [loading, setLoading] = useState(false);

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next && !ctx && file) {
      setLoading(true);
      try {
        setCtx(await readLineRange(file, m.line - 3, m.line + 6));
      } catch {
        /* arquivo indisponível: fica só a linha */
      } finally {
        setLoading(false);
      }
    }
  }

  return (
    <li className="rounded-lg bg-surface-2/60">
      <button type="button" onClick={() => void toggle()} aria-expanded={open} className="flex w-full items-start gap-3 px-3 py-2 text-left">
        <span className="w-36 shrink-0 font-mono text-[11px] text-muted tabular-nums">{logTime(m.timestamp)}</span>
        <span className={cn("w-11 shrink-0 font-mono text-[11px] font-medium", LEVEL_TONE[m.level ?? ""] ?? "text-muted")}>{m.level ?? "…"}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-mono text-xs" title={m.text}>{m.text}</span>
          {m.movement && <span className="block truncate text-[11px] text-muted">perto de: {m.movement}</span>}
        </span>
        <span className="shrink-0 font-mono text-[11px] text-muted">L{m.line}</span>
        <ChevronDown className={cn("mt-0.5 size-3.5 shrink-0 text-muted transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div className="space-y-2 px-3 pb-3">
          {loading ? (
            <p className="flex items-center gap-2 text-xs text-muted">
              <LoaderCircle className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden /> Lendo o trecho do arquivo…
            </p>
          ) : ctx ? (
            <pre className="max-h-64 overflow-auto rounded-md bg-background/60 p-2 font-mono text-[11px] leading-relaxed">
              {ctx.lines.map((l, i) => (
                <div key={i} className={cn(ctx.startLine + i === m.line && "bg-accent/15")}>
                  <span className="mr-3 inline-block w-12 text-right text-muted select-none">{ctx.startLine + i}</span>
                  {l}
                </div>
              ))}
            </pre>
          ) : (
            <pre className="overflow-auto whitespace-pre-wrap rounded-md bg-background/60 p-2 font-mono text-[11px]">{m.text}</pre>
          )}
          {canOpen && (
            <button type="button" onClick={onOpen} className="text-xs text-accent hover:underline">
              Abrir no explorador de eventos
            </button>
          )}
        </div>
      )}
    </li>
  );
}

/**
 * Cruza a solicitação aberta no DevTools com o server.log analisado na aba Logs: linhas que citam
 * o número ou o processo e erros/avisos a até 2 minutos de cada movimentação. Com o arquivo ainda
 * carregado, lê o log inteiro (no navegador); sem ele, usa só os erros guardados pela análise.
 */
export function RequestLogPanel({ report }: { report: RequestReport }) {
  const session = useLogSession();
  // O log não informa o fuso: começa no fuso do navegador (no suporte, em geral o mesmo do servidor).
  const [offset, setOffset] = useState<number>(() => {
    const browser = -new Date().getTimezoneOffset();
    return LOG_OFFSETS.some((o) => o.minutes === browser) ? browser : -180;
  });
  const query = useMemo(() => queryFromReport(report, offset), [report, offset]);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState<LogMatchKind | "todos">("todos");
  const abortRef = useRef<AbortController | null>(null);

  const retainedLines = useMemo(() => new Set(session?.result?.keptErrorEvents.map((e) => e.line) ?? []), [session?.result]);

  // Fora da tela Análises não há log para cruzar.
  if (!session) return null;
  const { result, file } = session;

  if (!result) {
    return (
      <Panel title="No server.log" icon={ScrollText}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">
            Analise um server.log na aba <strong>Logs</strong> para ver o que o servidor registrou sobre a solicitação #{report.id}: linhas
            que citam o número ou o processo e erros perto de cada movimentação.
          </p>
          <button
            type="button"
            onClick={session.goToLogs}
            className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-surface-2 px-3.5 text-sm font-medium text-foreground transition active:scale-[0.98] hover:bg-border/70 disabled:pointer-events-none disabled:opacity-50"
          >
            <Upload className="size-4" aria-hidden />
            Enviar server.log
          </button>
        </div>
      </Panel>
    );
  }

  const covers = coversRequest(result.summary.firstEpochMs, result.summary.lastEpochMs, query);

  async function search() {
    setError(null);
    setKind("todos");
    if (!file) {
      setOutcome({ matches: matchRetainedEvents(result!.keptErrorEvents, query), truncated: false, source: "guardados" });
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setProgress(0);
    try {
      const res = await scanLogForRequest(file, query, (read, total) => setProgress(total ? read / total : 0), controller.signal);
      setOutcome({ ...res, source: "arquivo" });
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError("Não foi possível ler o arquivo. Envie o server.log de novo na aba Logs.");
    } finally {
      setProgress(null);
      abortRef.current = null;
    }
  }

  const counts = outcome ? countByKind(outcome.matches) : null;
  const shown = outcome ? (kind === "todos" ? outcome.matches : outcome.matches.filter((m) => m.kind === kind)) : [];
  const evidence = shown
    .map((m) => `L${m.line} ${logTime(m.timestamp)} ${m.level ?? ""} [${KIND_LABEL[m.kind]}${m.movement ? `: ${m.movement}` : ""}] ${m.text}`)
    .join("\n");

  return (
    <Panel
      title="No server.log"
      icon={ScrollText}
      aside={<span className="max-w-64 truncate text-xs text-muted" title={result.fileName}>{result.fileName}</span>}
    >
      <div className="flex flex-wrap items-center gap-3">
        {progress === null ? (
          <button
            type="button"
            onClick={() => void search()}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition active:scale-[0.98] hover:opacity-90"
          >
            <Search className="size-4" aria-hidden />
            {outcome ? "Procurar de novo" : "Procurar no log"}
          </button>
        ) : (
          <div className="flex min-w-64 flex-1 items-center gap-3" role="status" aria-live="polite">
            <LoaderCircle className="size-4 animate-spin text-accent motion-reduce:animate-none" aria-hidden />
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2">
              <div className="h-full bg-accent transition-[width] duration-150" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
            <span className="text-xs text-muted tabular-nums">{Math.round(progress * 100)}%</span>
            <button type="button" onClick={() => abortRef.current?.abort()} className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-surface-2 px-3 text-xs font-medium text-foreground transition active:scale-[0.98] hover:bg-border/70 disabled:pointer-events-none disabled:opacity-50">
              <X className="size-3.5" aria-hidden /> Cancelar
            </button>
          </div>
        )}
        <label className="flex items-center gap-1.5 text-xs text-muted">
          Horário do log
          <select
            value={offset}
            onChange={(e) => {
              setOffset(Number(e.target.value));
              setOutcome(null);
            }}
            className="rounded-md bg-surface px-2 py-1 text-xs ring-1 ring-border focus:ring-2 focus:ring-accent focus:outline-none"
          >
            {LOG_OFFSETS.map((o) => (
              <option key={o.minutes} value={o.minutes}>{o.label}</option>
            ))}
          </select>
        </label>
        <p className="w-full text-xs text-muted">
          Procura <strong>#{report.id}</strong>
          {query.processId && <> e <strong>{query.processId}</strong></>}, mais erros e avisos a até 2 min de {query.movements.length} movimentação(ões).
        </p>
      </div>

      {covers === false && (
        <p className="flex items-start gap-2 rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          O período do log não inclui as movimentações desta solicitação. Os erros &quot;perto de movimentação&quot; não vão aparecer; confira
          o horário do log ou procure o server.log da data em que a solicitação andou.
        </p>
      )}
      {!file && (
        <p className="text-xs text-muted">
          O arquivo não está mais carregado nesta aba (a análise foi restaurada). A busca usa só os erros e avisos guardados.{" "}
          <button type="button" onClick={session.requestFile} className="text-accent hover:underline">Abrir o arquivo analisado</button> para ler o log inteiro.
        </p>
      )}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}

      {outcome && counts && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {(["todos", "solicitacao", "processo", "perto"] as const).map((k) => {
              const n = k === "todos" ? outcome.matches.length : counts[k];
              return (
                <button
                  key={k}
                  type="button"
                  aria-pressed={kind === k}
                  onClick={() => setKind(k)}
                  disabled={n === 0 && k !== "todos"}
                  className={cn(
                    "rounded-full px-2.5 py-1 text-xs transition-colors disabled:opacity-40",
                    kind === k ? "bg-primary text-primary-foreground" : "bg-surface-2 text-muted hover:text-foreground",
                  )}
                >
                  {k === "todos" ? "Todos" : KIND_LABEL[k]} <span className="tabular-nums">{n}</span>
                </button>
              );
            })}
            {shown.length > 0 && <CopyButton text={evidence} label="Copiar evidências" className="ml-auto" />}
          </div>
          {outcome.matches.length === 0 ? (
            <p className="rounded-lg bg-surface-2 px-3 py-4 text-center text-sm text-muted">
              Nada encontrado {outcome.source === "arquivo" ? "no log" : "nos erros guardados"} para esta solicitação.
            </p>
          ) : (
            <ul className="max-h-[28rem] space-y-1 overflow-y-auto pr-1">
              {shown.map((m) => (
                <MatchRow
                  key={`${m.line}-${m.kind}`}
                  m={m}
                  file={file}
                  canOpen={retainedLines.has(m.line)}
                  onOpen={() => session.openLine(m.line)}
                />
              ))}
            </ul>
          )}
          {outcome.truncated && (
            <p className="text-xs text-muted">Mostrando as primeiras {MAX_MATCHES} ocorrências. Refine abrindo o trecho no explorador da aba Logs.</p>
          )}
        </div>
      )}
    </Panel>
  );
}
