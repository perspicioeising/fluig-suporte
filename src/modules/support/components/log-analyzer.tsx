"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Activity, CloudDownload, ListTree, LoaderCircle, ScrollText, ShieldCheck, Timer, TriangleAlert, Upload, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { analyzeLogFile, type AnalysisResult, type Progress } from "../stream-reader";
import { formatBytes } from "../format";
import { LogResults, type SearchRequest } from "./log-results";
import type { FocusRequest } from "./log/events-explorer";
import { useEnvironment } from "@/modules/environments/components/environment-context";
import { downloadServerLog, type DownloadProgress } from "../server-log-client";

type Phase = "idle" | "downloading" | "reading" | "done" | "error";

/**
 * Tempo restante pela velocidade média até agora. Só aparece depois de alguns segundos e de 2% lidos:
 * antes disso a estimativa oscila demais. O ritmo varia ao longo do log (trechos com muitos stack
 * traces são mais lentos), então o texto é "cerca de".
 */
function remainingLabel(progress: Progress, elapsedMs: number): string | null {
  if (!progress.total || elapsedMs < 3_000 || progress.bytesRead < progress.total * 0.02) return null;
  const leftMs = ((progress.total - progress.bytesRead) * elapsedMs) / progress.bytesRead;
  if (leftMs < 60_000) return "Menos de 1 minuto restante";
  const min = Math.round(leftMs / 60_000);
  return `Cerca de ${min} ${min === 1 ? "minuto" : "minutos"} restante${min === 1 ? "" : "s"}`;
}

const WHAT_YOU_GET = [
  { icon: TriangleAlert, title: "Problemas conhecidos", text: "Erros recorrentes, com causa provável e referência oficial." },
  { icon: Activity, title: "Disponibilidade e reinícios", text: "Quando o servidor subiu e reiniciou." },
  { icon: Timer, title: "Operações lentas", text: "As operações que mais demoraram." },
  { icon: ListTree, title: "Explorador de eventos", text: "Linha do tempo, busca e filtros em todo o log." },
] as const;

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
  const [remaining, setRemaining] = useState<string | null>(null);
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
    setRemaining(null);
    setFile(file);
    onFile?.(file);
    const controller = new AbortController();
    abortRef.current = controller;
    const t0 = performance.now();
    try {
      const res = await analyzeLogFile(
        file,
        (p) => {
          setProgress(p);
          setRemaining(remainingLabel(p, performance.now() - t0));
        },
        controller.signal,
      );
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
      {!compact && phase !== "downloading" && phase !== "reading" && (
        <div className="space-y-4">
          <div className="grid gap-4 @3xl/main:grid-cols-2">
            {/* Arquivo local: o cartão inteiro é clicável e aceita soltar o arquivo. */}
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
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
                "group flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-border bg-surface px-6 py-10 text-center transition-colors hover:border-accent/60 hover:bg-surface-2 focus-visible:border-accent focus-visible:outline-none",
                dragging && "border-accent bg-surface-2",
              )}
            >
              <span className="flex size-12 items-center justify-center rounded-full bg-accent/10 text-accent transition-transform group-hover:scale-105">
                <Upload className="size-5" aria-hidden />
              </span>
              <span className="space-y-1">
                <span className="block text-sm font-semibold">
                  {dragging ? "Solte para analisar" : "Arraste o server.log ou clique para selecionar"}
                </span>
                <span className="block text-xs text-muted">Arquivos .log ou .txt, inclusive com vários GB</span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-2.5 py-1 text-[11px] text-muted group-hover:bg-surface">
                <ShieldCheck className="size-3.5 text-success" aria-hidden />
                Lido no seu navegador, não é enviado a nenhum servidor
              </span>
            </button>

            {/* Download direto do ambiente do cabeçalho. */}
            <div className="flex flex-col items-center justify-center gap-3 rounded-xl bg-surface px-6 py-10 text-center shadow-sm">
              <span className="flex size-12 items-center justify-center rounded-full bg-surface-2 text-accent">
                <CloudDownload className="size-5" aria-hidden />
              </span>
              {env?.portal ? (
                <>
                  <span className="space-y-1">
                    <span className="block text-sm font-semibold">Baixar do ambiente {env.name}</span>
                    <span className="block max-w-sm text-xs text-muted">
                      Busca o log completo pelo Controle de log do Fluig. O zip passa pelo Hubble só em trânsito e é
                      descompactado e analisado aqui no navegador.
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void fetchFromEnvironment()}
                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition active:scale-[0.98] hover:opacity-90"
                  >
                    <CloudDownload className="size-4" aria-hidden />
                    Baixar e analisar
                  </button>
                </>
              ) : (
                <span className="space-y-1">
                  <span className="block text-sm font-semibold">Baixar direto do ambiente</span>
                  <span className="block max-w-sm text-xs text-muted">
                    {env
                      ? `O ambiente ${env.name} não tem acesso ao portal configurado. `
                      : "Selecione um ambiente no cabeçalho. "}
                    Com usuário e senha do portal cadastrados em{" "}
                    <Link href="/ambientes" className="text-accent hover:underline">Ambientes</Link>, o log vem do servidor
                    sem precisar copiar o arquivo.
                  </span>
                </span>
              )}
            </div>
          </div>

          {/* O que o usuário recebe depois da análise. */}
          <ul className="grid gap-2 text-xs @xl/main:grid-cols-2 @4xl/main:grid-cols-4">
            {WHAT_YOU_GET.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex items-start gap-2.5 rounded-lg bg-surface/60 p-3">
                <Icon className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
                <span>
                  <span className="block font-medium text-foreground">{title}</span>
                  <span className="text-muted">{text}</span>
                </span>
              </li>
            ))}
          </ul>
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
          <p className="flex justify-between gap-3 text-xs text-muted tabular-nums">
            <span>{remaining ?? "Calculando o tempo restante…"}</span>
            <span>{pct}%</span>
          </p>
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
