"use client";

/**
 * Cópia local do log baixado do ambiente, no armazenamento privado do navegador (OPFS, Origin
 * Private File System). O log baixado só existia na memória da aba: ao mudar de tela, a análise
 * voltava, mas o arquivo não, e o contexto das ocorrências pedia o arquivo de novo (que o usuário
 * não tinha no disco).
 *
 * - O arquivo NUNCA sai do navegador; fica só neste computador, invisível como arquivo comum.
 * - Guarda no máximo um log (o da análise atual). Apagado ao limpar a análise, ao analisar outro
 *   arquivo e quando outro usuário entra no mesmo navegador (ver persistence.ts).
 * - Navegador sem suporte ou sem espaço: segue como antes (só em memória), sem erro para o usuário.
 */

const DIR = "hubble-logs";
/** Folga de espaço exigida além do tamanho do arquivo. */
const QUOTA_MARGIN = 1.1;

type WritableHandle = FileSystemFileHandle & { createWritable?: () => Promise<WritableStream<Uint8Array>> };

function opfsRoot(): Promise<FileSystemDirectoryHandle> | null {
  if (typeof navigator === "undefined" || typeof navigator.storage?.getDirectory !== "function") return null;
  return navigator.storage.getDirectory();
}

/** Nome válido no OPFS (sem barras), mantendo o nome original para a conferência do arquivo. */
function safeName(name: string): string {
  return name.replace(/[\\/]/g, "_").slice(0, 200) || "server.log";
}

/** Apaga a cópia guardada (se houver). Nunca lança. */
export async function removeStoredLogs(): Promise<void> {
  try {
    const root = await opfsRoot();
    await root?.removeEntry(DIR, { recursive: true });
  } catch {
    /* nada guardado ou sem suporte */
  }
}

/**
 * Grava a cópia do log baixado e devolve o arquivo lido do disco com o acesso a ele (para reabrir
 * ao voltar à tela). Null quando não dá para guardar: a análise segue com o arquivo em memória.
 */
export async function storeDownloadedLog(file: File): Promise<{ file: File; handle: FileSystemFileHandle } | null> {
  const rootPromise = opfsRoot();
  if (!rootPromise) return null;
  try {
    const estimate = await navigator.storage.estimate?.();
    if (estimate?.quota !== undefined && estimate.quota - (estimate.usage ?? 0) < file.size * QUOTA_MARGIN) return null;
    // Um log por vez: a cópia anterior sai antes de gravar a nova.
    await removeStoredLogs();
    const root = await rootPromise;
    const dir = await root.getDirectoryHandle(DIR, { create: true });
    const handle = (await dir.getFileHandle(safeName(file.name), { create: true })) as WritableHandle;
    // Safari só grava no OPFS dentro de Worker: sem createWritable aqui, desiste.
    if (typeof handle.createWritable !== "function") {
      await removeStoredLogs();
      return null;
    }
    const writable = await handle.createWritable();
    await file.stream().pipeTo(writable);
    return { file: await handle.getFile(), handle };
  } catch {
    // Sem espaço no meio da gravação, aba fechando etc.: não deixa cópia pela metade.
    await removeStoredLogs();
    return null;
  }
}
