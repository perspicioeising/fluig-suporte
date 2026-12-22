"use client";

import { useEffect, useRef, useState } from "react";
import { FileSearch, LoaderCircle, X } from "lucide-react";
import { runFullSearch } from "../../full-search-parallel";
import { termOf, type SearchHit, type SearchSpec, type TermResult } from "../../full-search";
import type { LineIndex } from "../../line-index";
import type { LogEvent } from "../../log-parser";
import { createWorkerRunner } from "../../worker-runner";

/** A partir daqui a busca só roda quando o usuário pede (Enter ou botão), não a cada termo digitado. */
export const CONFIRM_SEARCH_BYTES = 1024 ** 3;
const MAX_HITS = 5000;
const DEBOUNCE_MS = 450;
const CACHE_SIZE = 6;

export type FileSearchState =
  | { status: "idle" }
  | { status: "waiting" }
  | { status: "running"; progress: number }
  | { status: "done"; result: TermResult; ms: number; partial: boolean }
  | { status: "error"; message: string };

/**
 * Busca do termo (ou do nível) no server.log inteiro, em Web Workers quando o arquivo é grande.
 * Guarda os últimos resultados (voltar a um termo não lê de novo) e cancela a busca anterior.
 * Arquivo acima de CONFIRM_SEARCH_BYTES: fica "waiting" até confirm().
 */
export function useFileSearch(file: File | null, lineIndex: LineIndex | null, spec: SearchSpec | null) {
  const key = spec ? JSON.stringify(spec) : null;
  const [cache, setCache] = useState<Map<string, Extract<FileSearchState, { status: "done" }>>>(() => new Map());
  const [live, setLive] = useState<{ key: string; state: FileSearchState } | null>(null);
  const [confirmed, setConfirmed] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const large = !!file && file.size >= CONFIRM_SEARCH_BYTES;
  const cached = key ? cache.get(key) : undefined;
  const shouldRun = !!file && !!key && !cached && (!large || confirmed === key);

  useEffect(() => {
    if (!shouldRun || !file || !key || !spec) return;
    const controller = new AbortController();
    abortRef.current?.abort();
    abortRef.current = controller;
    const t = setTimeout(
      () => {
        const started = Date.now();
        setLive({ key, state: { status: "running", progress: 0 } });
        let last = -1;
        runFullSearch(file, [termOf(spec)], {
          lineIndex,
          createRunner: () => createWorkerRunner(),
          maxHits: MAX_HITS,
          signal: controller.signal,
          onProgress: (read, total) => {
            const pct = total ? Math.floor((read / total) * 100) : 0;
            if (pct !== last) {
              last = pct;
              setLive({ key, state: { status: "running", progress: pct } });
            }
          },
        })
          .then((r) => {
            const done = { status: "done" as const, result: r.terms[0], ms: Date.now() - started, partial: r.stoppedAtLine !== undefined };
            setCache((c) => {
              const next = new Map(c);
              next.set(key, done);
              if (next.size > CACHE_SIZE) next.delete(next.keys().next().value as string);
              return next;
            });
            setLive(null);
          })
          .catch((e: Error) => {
            setLive(e.name === "AbortError" ? null : { key, state: { status: "error", message: "Não foi possível ler o arquivo. Selecione-o novamente na aba Logs." } });
          });
      },
      large ? 0 : DEBOUNCE_MS,
    );
    return () => {
      clearTimeout(t);
      controller.abort();
    };
    // spec é derivado de key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shouldRun, file, key, lineIndex, large]);

  const state: FileSearchState = !key || !file
    ? { status: "idle" }
    : cached ?? (live?.key === key ? live.state : large && confirmed !== key ? { status: "waiting" } : { status: "running", progress: 0 });

  return {
    state,
    large,
    confirm: () => key && setConfirmed(key),
    cancel: () => {
      abortRef.current?.abort();
      setConfirmed(null);
      setLive(null);
    },
  };
}

/** Linha achada → evento mínimo para a lista (o detalhe completo é lido do arquivo ao abrir). */
export function hitToEvent(h: SearchHit): LogEvent {
  const message = h.text.replace(/^(?:\d{4}-\d{2}-\d{2} )?\d{2}:\d{2}:\d{2}[,.]\d{3}\s+[A-Z]+\s+\[[^\]]*\]\s+(?:\((?:[^()]|\([^()]*\))*\)\s+)?/, "");
  return {
    timestamp: h.timestamp ?? "",
    epochMs: h.epochMs ?? 0,
    level: h.level ?? "INFO",
    category: h.category ?? "",
    thread: h.thread ?? "",
    message,
    detail: "",
    line: h.line,
  };
}

const sizeLabel = (bytes: number) => (bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : `${Math.round(bytes / 1024 ** 2)} MB`);

/** Faixa de estado da busca no arquivo inteiro (aguardando confirmação, lendo, erro, resumo). */
export function FileSearchBar({
  state,
  what,
  file,
  onConfirm,
  onCancel,
}: {
  state: FileSearchState;
  what: string;
  file: File;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (state.status === "idle") return null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-accent/5 px-3 py-2 text-xs ring-1 ring-accent/25" role="status" aria-live="polite">
      <FileSearch className="size-3.5 shrink-0 text-accent" aria-hidden />
      {state.status === "waiting" && (
        <>
          <span>
            Arquivo grande ({sizeLabel(file.size)}): a busca por {what} em todas as linhas leva algum tempo. Abaixo, só os erros e avisos guardados.
          </span>
          <button type="button" onClick={onConfirm} className="rounded-md bg-primary px-2.5 py-1 font-medium text-primary-foreground hover:opacity-90">
            Procurar no arquivo inteiro (Enter)
          </button>
        </>
      )}
      {state.status === "running" && (
        <span className="flex min-w-56 flex-1 items-center gap-2">
          <LoaderCircle className="size-3.5 animate-spin text-accent motion-reduce:animate-none" aria-hidden />
          <span>Lendo o arquivo inteiro ({what})…</span>
          <span className="h-1.5 min-w-24 flex-1 overflow-hidden rounded-full bg-surface-2">
            <span className="block h-full bg-accent transition-[width] duration-150" style={{ width: `${state.progress}%` }} />
          </span>
          <span className="tabular-nums text-muted">{state.progress}%</span>
          <button type="button" onClick={onCancel} className="inline-flex items-center gap-1 text-muted hover:text-foreground" aria-label="Cancelar a busca">
            <X className="size-3.5" aria-hidden /> Cancelar
          </button>
        </span>
      )}
      {state.status === "error" && <span className="text-danger">{state.message}</span>}
      {state.status === "done" && (
        <span>
          Arquivo inteiro, todos os níveis: <strong className="tabular-nums">{state.result.total.toLocaleString("pt-BR")}</strong> linha(s) com {what}
          <span className="text-muted"> · {(state.ms / 1000).toFixed(1)} s</span>
          {state.result.ungrouped > 0 && <span className="text-muted"> · {state.result.ungrouped.toLocaleString("pt-BR")} em padrões raros não listados</span>}
          {state.partial && <span className="text-warning"> · leitura interrompida</span>}
        </span>
      )}
    </div>
  );
}
