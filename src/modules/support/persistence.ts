"use client";

import type { AnalysisResult } from "./stream-reader";
import type { ParsedConfig } from "./config-parser";
import type { ConfigIssue } from "./config-validation";
import type { ErrorGroup } from "./log-analysis";
import { removeStoredLogs } from "./log-file-store";
import { clearDevtools } from "@/modules/inspector/persistence";

/**
 * Persistência da análise de suporte no navegador. O log BRUTO nunca é enviado. Aqui fica o
 * resultado agregado e, no Chrome/Edge, a permissão para reabrir o arquivo local. O log baixado do
 * ambiente tem uma cópia local à parte (log-file-store.ts), apagada junto com a análise.
 *
 * - IndexedDB guarda a análise inteira, sem truncar stack traces (o sessionStorage limita a ~5 MB,
 *   e a análise de um log de 14 GB tem ~70 MB). Fica até o "Limpar análise".
 * - Cada análise guarda o id do usuário que a fez: outra conta no mesmo navegador não a vê (é
 *   descartada ao abrir a tela).
 * - O sessionStorage guarda só os padrões de erro mais frequentes, lidos de forma síncrona pela
 *   busca Ctrl+K.
 */
/** `text`: conteúdo já mascarado, para a comparação linha a linha (análises antigas não têm). */
export type ConfigAnalyzed = { fileName: string; parsed: ParsedConfig; issues: ConfigIssue[]; text?: string; label?: string };

export type StoredAnalysis = {
  logResult: AnalysisResult | null;
  configs: ConfigAnalyzed[];
  /** Acesso ao arquivo analisado (Chrome/Edge), para reabri-lo sem procurar de novo. */
  fileHandle?: FileSystemFileHandle | null;
};

type Record_ = StoredAnalysis & { version: 2; ownerId: string; savedAt: number };

const DB_NAME = "hubble-analise";
const STORE = "estado";
const KEY = "atual";
const LEGACY_KEY = "fluig.support.analysis.v1";
const PALETTE_KEY = "fluig.support.groups.v1";
const PALETTE_GROUPS = 40;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = run(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** Padrões para a busca Ctrl+K (pequeno, síncrono). */
function savePaletteGroups(groups: ErrorGroup[]) {
  try {
    if (groups.length === 0) sessionStorage.removeItem(PALETTE_KEY);
    else sessionStorage.setItem(PALETTE_KEY, JSON.stringify(groups.slice(0, PALETTE_GROUPS)));
  } catch {
    /* sem storage: a paleta só não mostra os padrões */
  }
}

export function loadPaletteGroups(): ErrorGroup[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(sessionStorage.getItem(PALETTE_KEY) ?? "[]") as ErrorGroup[];
  } catch {
    return [];
  }
}

/** Salva o estado atual do usuário. Silencioso em caso de falha (cota, modo privado). */
export async function saveAnalysis(ownerId: string, state: StoredAnalysis): Promise<void> {
  if (typeof window === "undefined") return;
  savePaletteGroups(state.logResult?.summary.errorGroups ?? []);
  if (!state.logResult && state.configs.length === 0) return clearAnalysis();
  const record: Record_ = { version: 2, ownerId, savedAt: Date.now(), ...state, fileHandle: state.fileHandle ?? null };
  try {
    await withStore("readwrite", (s) => s.put(record, KEY));
  } catch {
    // Handle não clonável neste navegador: salva sem ele.
    try {
      await withStore("readwrite", (s) => s.put({ ...record, fileHandle: null }, KEY));
    } catch {
      /* sem IndexedDB: a análise vale só enquanto a tela estiver aberta */
    }
  }
}

/** Análise salva por este usuário, ou null. A de outro usuário é apagada. */
export async function loadAnalysis(ownerId: string): Promise<StoredAnalysis | null> {
  if (typeof window === "undefined") return null;
  try {
    sessionStorage.removeItem(LEGACY_KEY); // formato antigo (truncado); não é mais lido
  } catch {
    /* ignora */
  }
  try {
    const record = (await withStore("readonly", (s) => s.get(KEY))) as Record_ | undefined;
    if (!record || record.version !== 2) return null;
    if (record.ownerId !== ownerId) {
      await clearAnalysis();
      return null;
    }
    savePaletteGroups(record.logResult?.summary.errorGroups ?? []);
    return { logResult: record.logResult ?? null, configs: record.configs ?? [], fileHandle: record.fileHandle ?? null };
  } catch {
    return null;
  }
}

/** Apaga a análise salva ("Limpar análise"). */
export async function clearAnalysis(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(PALETTE_KEY);
    sessionStorage.removeItem(LEGACY_KEY);
  } catch {
    /* ignora */
  }
  try {
    await withStore("readwrite", (s) => s.delete(KEY));
  } catch {
    /* sem IndexedDB: nada salvo */
  }
  // Cópia local do log baixado do ambiente (log-file-store.ts) sai junto com a análise.
  await removeStoredLogs();
  // Consultas do DevTools (solicitação, dataset, raio-x) de todos os ambientes: também são dados do
  // cliente guardados neste navegador.
  clearDevtools();
}
