import { Unzip, UnzipInflate, type UnzipFile } from "fflate";

/** Junta os pedaços em Blob a cada 32 MB: o navegador guarda Blobs grandes em disco, não na memória do JS. */
const FLUSH_BYTES = 32 * 1024 * 1024;

class BlobSink {
  private parts: Blob[] = [];
  private pending: Uint8Array[] = [];
  private pendingBytes = 0;
  size = 0;
  push(chunk: Uint8Array) {
    this.pending.push(chunk);
    this.pendingBytes += chunk.byteLength;
    this.size += chunk.byteLength;
    if (this.pendingBytes >= FLUSH_BYTES) this.flush();
  }
  flush() {
    if (this.pending.length === 0) return;
    this.parts.push(new Blob(this.pending as BlobPart[]));
    this.pending = [];
    this.pendingBytes = 0;
  }
  toFile(name: string): File {
    this.flush();
    return new File(this.parts, name, { type: "text/plain" });
  }
}

/** Arquivo de log dentro do zip (o Fluig empacota o server.log; aceita também .log/.txt rotacionados). */
export function isLogEntry(name: string): boolean {
  const base = name.split("/").pop() ?? name;
  return /\.(log|txt)$/i.test(base) || /^server\.log(\.\S+)?$/i.test(base);
}

export type DownloadProgress = { downloaded: number; extracted: number };

/** Como o download funciona (texto da tela do analisador). */
export const SERVER_LOG_NOTE =
  "Busca o log completo pelo Controle de log do Fluig. O zip passa pelo Fluig Hubble só em trânsito e é descompactado e analisado aqui no navegador.";

/**
 * Baixa o log do servidor do ambiente pelo Fluig Hubble e descompacta no navegador enquanto chega
 * (fflate em streaming). Devolve um File pronto para o analisador, que continua rodando só aqui.
 */
export async function downloadServerLog(environmentId: string, onProgress: (p: DownloadProgress) => void, signal: AbortSignal): Promise<File> {
  const res = await fetch(`/api/logs/server?environmentId=${encodeURIComponent(environmentId)}`, { signal, cache: "no-store" });
  const type = res.headers.get("content-type") ?? "";
  if (!res.ok || !res.body) {
    const msg = type.includes("application/json") ? ((await res.json().catch(() => null)) as { error?: string } | null)?.error : null;
    throw new Error(msg ?? (res.redirected ? "Sessão expirada. Entre novamente." : "Não foi possível baixar o log do ambiente."));
  }
  return fileFromLogResponse(res, res.headers.get("x-log-file-name") ?? "server.zip", onProgress);
}

/**
 * Lê a resposta do download do log (zip ou texto) e devolve o arquivo de log, descompactando em
 * streaming. Usado pelo Fluig Hubble e pelo widget do Fluig (que baixa do próprio Fluig, na mesma origem).
 */
export async function fileFromLogResponse(res: Response, zipName: string, onProgress: (p: DownloadProgress) => void): Promise<File> {
  if (!res.body) throw new Error("O servidor não devolveu o arquivo do log.");
  const type = res.headers.get("content-type") ?? "";
  const reader = res.body.getReader();
  let downloaded = 0;

  // Sem zip (texto puro): grava direto.
  if (!/zip/i.test(type) && !/\.zip$/i.test(zipName)) {
    const sink = new BlobSink();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      downloaded += value.byteLength;
      sink.push(value);
      onProgress({ downloaded, extracted: sink.size });
    }
    return sink.toFile(zipName.replace(/\.(zip|gz)$/i, "") || "server.log");
  }

  const sink = new BlobSink();
  let chosen: string | null = null;
  let failure: Error | null = null;
  const unzip = new Unzip();
  unzip.register(UnzipInflate);
  // Usa o primeiro arquivo de log do zip; os demais são ignorados (não são descompactados).
  unzip.onfile = (file: UnzipFile) => {
    if (chosen || !isLogEntry(file.name)) return;
    chosen = file.name;
    file.ondata = (err, data) => {
      if (err) {
        failure = err instanceof Error ? err : new Error(String(err));
        return;
      }
      sink.push(data);
    };
    file.start();
  };

  for (;;) {
    const { value, done } = await reader.read();
    if (done) {
      unzip.push(new Uint8Array(0), true);
      break;
    }
    downloaded += value.byteLength;
    unzip.push(value);
    if (failure) throw new Error("O zip do log está corrompido ou incompleto.");
    onProgress({ downloaded, extracted: sink.size });
  }
  if (failure) throw new Error("O zip do log está corrompido ou incompleto.");
  if (!chosen) throw new Error("O zip não trouxe nenhum arquivo .log.");
  const base = (chosen as string).split("/").pop() ?? "server.log";
  // Nome com a data do zip (ex.: server-20261201-2250.log) para não confundir análises.
  const stamped = /^server\.log$/i.test(base) ? zipName.replace(/\.zip$/i, ".log") : base;
  return sink.toFile(stamped);
}
