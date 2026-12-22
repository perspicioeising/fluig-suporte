"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FileSearch, LoaderCircle, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { searchLogFile, textTerm, type TermResult } from "../../full-search";
import { formatLogTime } from "../../format";
import type { LogLevel } from "../../log-parser";

const ROW_H = 40;
const LIST_H = 360;
const MAX_HITS = 5000;
const DEBOUNCE_MS = 600;

const LEVEL_TONE: Partial<Record<LogLevel, string>> = { FATAL: "text-danger", ERROR: "text-danger", WARN: "text-warning", INFO: "text-accent" };
const LEVELS: LogLevel[] = ["FATAL", "ERROR", "WARN", "INFO", "DEBUG", "TRACE"];

type State =
  | { status: "idle" }
  | { status: "running"; progress: number }
  | { status: "done"; result: TermResult; stoppedAtLine?: number; ms: number }
  | { status: "error"; message: string };

/**
 * Busca do termo no server.log inteiro (todos os níveis), ao lado da lista de erros e avisos
 * guardados. Lê o arquivo no navegador a cada termo novo (com pausa na digitação) e cancela a busca
 * anterior. Os filtros de nível e de período da tela valem também aqui.
 */
export function FullFileSearch({
  term,
  file,
  mode,
  range,
  selectedLine,
  onOpen,
  onRequestFile,
}: {
  term: string;
  file: File | null;
  mode: "todos" | "erros" | "avisos";
  range: [number, number] | null;
  selectedLine: number | null;
  onOpen: (line: number) => void;
  onRequestFile?: () => void;
}) {
  const [state, setState] = useState<State>({ status: "idle" });
  const [level, setLevel] = useState<LogLevel | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const q = term.trim();

  useEffect(() => {
    if (!file || q.length < 2) return;
    const controller = new AbortController();
    abortRef.current?.abort();
    abortRef.current = controller;
    const t = setTimeout(() => {
      const started = Date.now();
      setState({ status: "running", progress: 0 });
      setLevel(null);
      let last = -1;
      searchLogFile(file, [textTerm(q)], {
        maxHits: MAX_HITS,
        signal: controller.signal,
        onProgress: (read, total) => {
          const pct = total ? Math.floor((read / total) * 100) : 0;
          if (pct !== last) {
            last = pct;
            setState({ status: "running", progress: pct });
          }
        },
      })
        .then((r) => setState({ status: "done", result: r.terms[0], stoppedAtLine: r.stoppedAtLine, ms: Date.now() - started }))
        .catch((e: Error) => {
          if (e.name !== "AbortError") setState({ status: "error", message: "Não foi possível ler o arquivo. Selecione-o novamente na aba Logs." });
        });
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(t);
      controller.abort();
    };
  }, [file, q]);

  const done = state.status === "done" ? state : null;
  const hits = useMemo(() => {
    if (!done) return [];
    return done.result.hits.filter((h) => {
      if (level && h.level !== level) return false;
      if (mode === "erros" && h.level !== "ERROR" && h.level !== "FATAL") return false;
      if (mode === "avisos" && h.level !== "WARN") return false;
      if (range && (h.epochMs === null || h.epochMs < range[0] || h.epochMs >= range[1])) return false;
      return true;
    });
  }, [done, level, mode, range]);

  if (q.length < 2) return null;

  if (!file) {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-lg bg-surface-2/60 px-3 py-2 text-xs text-muted">
        <FileSearch className="size-3.5 shrink-0" aria-hidden />
        A lista abaixo tem só os erros e avisos guardados pela análise. Para procurar “{q}” no arquivo inteiro (INFO inclusive), abra o arquivo analisado.
        {onRequestFile && (
          <button type="button" onClick={onRequestFile} className="text-accent hover:underline">
            Abrir o arquivo
          </button>
        )}
      </div>
    );
  }

  const start = Math.max(0, Math.floor(scrollTop / ROW_H) - 4);
  const end = Math.min(hits.length, Math.ceil((scrollTop + LIST_H) / ROW_H) + 4);
  const total = done?.result.total ?? 0;
  const filtered = !!level || mode !== "todos" || !!range;

  return (
    <section aria-label="Busca no arquivo inteiro" className="space-y-2 rounded-xl border border-accent/30 bg-accent/5 p-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-accent">
          <FileSearch className="size-3.5" aria-hidden /> No arquivo inteiro
        </span>
        {state.status === "running" && (
          <span className="flex min-w-48 flex-1 items-center gap-2" role="status" aria-live="polite">
            <LoaderCircle className="size-3.5 animate-spin text-accent motion-reduce:animate-none" aria-hidden />
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
              <span className="block h-full bg-accent transition-[width] duration-150" style={{ width: `${state.progress}%` }} />
            </span>
            <span className="tabular-nums text-muted">{state.progress}%</span>
            <button type="button" onClick={() => abortRef.current?.abort()} className="inline-flex items-center gap-1 text-muted hover:text-foreground" aria-label="Cancelar a busca">
              <X className="size-3.5" aria-hidden /> Cancelar
            </button>
          </span>
        )}
        {state.status === "error" && <span className="text-danger">{state.message}</span>}
        {done && (
          <>
            <span>
              <strong className="tabular-nums">{total.toLocaleString("pt-BR")}</strong> linha(s) com “{q}”
              <span className="text-muted"> · {(done.ms / 1000).toFixed(1)} s</span>
            </span>
            {LEVELS.filter((l) => done.result.byLevel[l]).map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={level === l}
                onClick={() => setLevel((v) => (v === l ? null : l))}
                className={cn("rounded-full px-2 py-0.5 font-mono transition-colors", level === l ? "bg-primary text-primary-foreground" : "bg-surface-2 text-muted hover:text-foreground")}
              >
                {l} <span className="tabular-nums">{done.result.byLevel[l]!.toLocaleString("pt-BR")}</span>
              </button>
            ))}
          </>
        )}
      </div>

      {done && total === 0 && <p className="text-xs text-muted">Nenhuma linha do arquivo contém “{q}” (sem diferenciar maiúsculas nem acentos).</p>}
      {done && total > 0 && (
        <>
          {(filtered || total > done.result.hits.length) && (
            <p className="text-[11px] text-muted">
              {filtered && `${hits.length.toLocaleString("pt-BR")} com os filtros de nível e período. `}
              {total > done.result.hits.length && `Lista com as primeiras ${MAX_HITS.toLocaleString("pt-BR")}; o total e os níveis são do arquivo inteiro.`}
            </p>
          )}
          {hits.length > 0 && (
            <div
              role="listbox"
              aria-label="Linhas do arquivo com o termo"
              onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
              style={{ height: Math.min(LIST_H, hits.length * ROW_H) }}
              className="overflow-y-auto rounded-lg bg-surface"
            >
              <div className="relative" style={{ height: hits.length * ROW_H }}>
                {hits.slice(start, end).map((h, i) => (
                  <button
                    key={h.line}
                    type="button"
                    role="option"
                    aria-selected={selectedLine === h.line}
                    onClick={() => onOpen(h.line)}
                    style={{ position: "absolute", top: (start + i) * ROW_H, height: ROW_H, left: 0, right: 0 }}
                    className={cn(
                      "flex items-center gap-3 border-b border-border px-3 text-left transition-colors hover:bg-surface-2",
                      selectedLine === h.line && "bg-surface-2 shadow-[inset_2px_0_0_var(--accent)]",
                    )}
                  >
                    <span className={cn("w-11 shrink-0 font-mono text-[11px] font-semibold", (h.level && LEVEL_TONE[h.level]) ?? "text-muted")}>{h.level ?? "…"}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-mono text-xs" title={h.text}>{h.text.replace(/^\S+ \S+\s+\w+\s+/, "")}</span>
                      <span className="block truncate font-mono text-[10px] text-muted">
                        linha {h.line.toLocaleString("pt-BR")}
                        {h.epochMs !== null && ` · ${formatLogTime(h.epochMs)}`}
                        {h.thread && ` · ${h.thread}`}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
      {done?.stoppedAtLine && <p className="text-[11px] text-warning">Leitura interrompida na linha {done.stoppedAtLine.toLocaleString("pt-BR")}.</p>}
    </section>
  );
}
