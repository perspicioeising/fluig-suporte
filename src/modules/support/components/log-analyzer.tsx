"use client";

import { useRef, useState } from "react";
import { CloudDownload, LoaderCircle, ScrollText, Upload, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { analyzeLogFile, type AnalysisResult, type Progress } from "../stream-reader";
import { formatBytes } from "../format";
import { LogResults, type SearchRequest } from "./log-results";
import type { FocusRequest } from "./log/events-explorer";
import { useEnvironment } from "@/modules/environments/components/environment-context";
import { downloadServerLog, type DownloadProgress } from "../server-log-client";

type Phase = "idle" | "downloading" | "reading" | "done" | "error";

/**
 * Analisador de server.log. O arquivo é lido NO NAVEGADOR em streaming (nunca é enviado
 * ao servidor), então suporta arquivos muito grandes sem estourar memória.
 */
export function LogAnalyzer({
  onResult,
  onFile,
  initialResult = null,
  focus = null,
  search = null,
}: {
  onResult?: (r: AnalysisResult | null) => void;
  /** Arquivo em análise (para outras abas lerem o log, ex.: DevTools). */
  onFile?: (f: File | null) => void;
  /** Resultado restaurado (sessionStorage) para reexibir ao voltar à tela. */
  initialResult?: AnalysisResult | null;
  /** Pedido para abrir um evento por linha no explorador (citações da IA). */
  focus?: FocusRequest;
  /** Pedido de busca por texto no explorador (paleta de comandos). */
  search?: SearchRequest;
} = {}) {
  const [phase, setPhase] = useState<Phase>(initialResult ? "done" : "idle");
  const [progress, setProgress] = useState<Progress>({ bytesRead: 0, total: 0 });
  const [result, setResult] = useState<AnalysisResult | null>(initialResult);
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  // Ambiente do cabeçalho: com acesso ao portal, o log pode vir direto do Controle de log do Fluig.
  const env = useEnvironment()?.current ?? null;
  const [download, setDownload] = useState<DownloadProgress | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function run(file: File) {
    setPhase("reading");
    setResult(null);
    setError(null);
    setProgress({ bytesRead: 0, total: file.size });
    setFile(file);
    onFile?.(file);
    const controller = new AbortController();
    abortRef.current = controller;
    const t0 = performance.now();
    try {
      const res = await analyzeLogFile(file, (p) => setProgress(p), controller.signal);
      setElapsed(performance.now() - t0);
      setResult(res);
      onResult?.(res);
      setPhase("done");
    } catch (e) {
      if ((e as Error).name === "AbortError") {
        setPhase("idle");
      } else {
        setError("Não foi possível ler o arquivo. Verifique se é um server.log de texto.");
        setPhase("error");
      }
    } finally {
      abortRef.current = null;
    }
  }

  async function fetchFromEnvironment() {
    if (!env) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setError(null);
    setDownload({ downloaded: 0, extracted: 0 });
    setPhase("downloading");
    let file: File;
    try {
      file = await downloadServerLog(env.id, setDownload, controller.signal);
    } catch (e) {
      abortRef.current = null;
      setDownload(null);
      if ((e as Error).name === "AbortError") {
        setPhase(result ? "done" : "idle");
      } else {
        setError((e as Error).message || "Não foi possível baixar o log do ambiente.");
        setPhase("error");
      }
      return;
    }
    abortRef.current = null;
    setDownload(null);
    await run(file);
  }

  function pick(files: FileList | null) {
    const file = files?.[0];
    if (file) void run(file);
  }

  // Com o log já analisado, a área grande de upload vira uma barra compacta (mais espaço para o resultado).
  const compact = phase === "done" && !!result;
  const pct = progress.total ? Math.round((progress.bytesRead / progress.total) * 100) : 0;

  return (
    <div className="space-y-4">
      <input
        ref={inputRef}
        type="file"
        accept=".log,.txt,text/plain"
        className="hidden"
        onChange={(e) => pick(e.target.files)}
      />

      {/* Dropzone (some depois da análise, dando lugar à barra compacta) */}
      {!compact && phase !== "downloading" && (
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          pick(e.dataTransfer.files);
        }}
        className={cn(
          "rounded-lg border-2 border-dashed border-border bg-surface p-6 text-center transition-colors",
          dragging && "border-accent bg-surface-2",
        )}
      >
        <ScrollText className="mx-auto size-8 text-accent" aria-hidden />
        <p className="mt-2 text-sm font-medium">Arraste o server.log aqui ou selecione o arquivo</p>
        <p className="mt-1 text-xs text-muted">
          Lido no seu navegador, em streaming — o arquivo <strong>não é enviado</strong> a nenhum servidor. Suporta
          arquivos grandes (vários GB).
        </p>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={phase === "reading"}
          className="mt-3 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60"
        >
          <Upload className="size-4" aria-hidden />
          Selecionar arquivo
        </button>
        {env?.portal && (
          <div className="mt-4 border-t border-border pt-4">
            <button
              type="button"
              onClick={() => void fetchFromEnvironment()}
              disabled={phase === "reading"}
              className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-surface-2 px-3.5 text-sm font-medium text-foreground transition active:scale-[0.98] hover:bg-border/70 disabled:pointer-events-none disabled:opacity-50"
            >
              <CloudDownload className="size-4" aria-hidden />
              Baixar do ambiente {env.name}
            </button>
            <p className="mt-1.5 text-xs text-muted">
              Usa o Controle de log do Fluig (log completo do servidor, em zip). O arquivo passa pelo Hubble só em trânsito e é
              descompactado e analisado aqui no navegador.
            </p>
          </div>
        )}
      </div>
      )}

      {/* Download do ambiente */}
      {phase === "downloading" && download && (
        <div className="space-y-2 rounded-xl bg-surface p-5 shadow-sm" role="status" aria-live="polite">
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="flex items-center gap-2">
              <LoaderCircle className="size-4 animate-spin text-accent motion-reduce:animate-none" aria-hidden />
              {download.downloaded === 0
                ? `Pedindo o log ao ambiente ${env?.name ?? ""}… o Fluig gera o zip na hora.`
                : `Baixando do ambiente ${env?.name ?? ""}: ${formatBytes(download.downloaded)} recebidos · ${formatBytes(download.extracted)} descompactados`}
            </span>
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-surface-2 px-3 text-xs font-medium text-foreground transition active:scale-[0.98] hover:bg-border/70 disabled:pointer-events-none disabled:opacity-50"
            >
              <X className="size-3.5" aria-hidden />
              Cancelar
            </button>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-surface-2">
            <div className="h-full w-1/3 animate-pulse rounded-full bg-accent motion-reduce:animate-none" />
          </div>
          <p className="text-xs text-muted">Depois do download, a análise começa sozinha.</p>
        </div>
      )}

      {/* Progresso */}
      {phase === "reading" && (
        <div className="space-y-2 rounded-xl bg-surface p-5 shadow-sm" role="status" aria-live="polite">
          <div className="flex items-center justify-between text-sm">
            <span className="flex items-center gap-2">
              <LoaderCircle className="size-4 animate-spin text-accent motion-reduce:animate-none" aria-hidden />
              Analisando... {formatBytes(progress.bytesRead)} de {formatBytes(progress.total)}
            </span>
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-surface-2 px-3 text-xs font-medium text-foreground transition active:scale-[0.98] hover:bg-border/70 disabled:pointer-events-none disabled:opacity-50"
            >
              <X className="size-3.5" aria-hidden />
              Cancelar
            </button>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-surface-2">
            <div className="h-full bg-accent transition-[width] duration-150" style={{ width: `${pct}%` }} />
          </div>
          <p className="text-right text-xs text-muted tabular-nums">{pct}%</p>
        </div>
      )}

      {error && (
        <p role="alert" className="rounded-md border border-danger/40 bg-danger/10 p-3 text-sm text-danger">
          {error}
        </p>
      )}

      {phase === "done" && result && (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-surface shadow-sm px-4 py-2.5 text-sm">
            <ScrollText className="size-4 shrink-0 text-accent" aria-hidden />
            <span className="min-w-0 truncate font-medium" title={result.fileName}>{result.fileName}</span>
            <span className="text-xs text-muted">
              {formatBytes(result.fileSize)} · {elapsed > 0 ? `analisado em ${(elapsed / 1000).toFixed(1)}s` : "análise anterior restaurada"}
            </span>
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="ml-auto inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-surface-2 px-3 text-xs font-medium text-foreground transition active:scale-[0.98] hover:bg-border/70 disabled:pointer-events-none disabled:opacity-50"
            >
              <Upload className="size-3.5" aria-hidden />
              Analisar outro arquivo
            </button>
            {env?.portal && (
              <button
                type="button"
                onClick={() => void fetchFromEnvironment()}
                className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-surface-2 px-3 text-xs font-medium text-foreground transition active:scale-[0.98] hover:bg-border/70 disabled:pointer-events-none disabled:opacity-50"
                title={`Baixa de novo o log do servidor de ${env.name}`}
              >
                <CloudDownload className="size-3.5" aria-hidden />
                Baixar de {env.name}
              </button>
            )}
          </div>
          <LogResults result={result} focus={focus} search={search} file={file} />
        </>
      )}
    </div>
  );
}
