/**
 * Acesso ao Fluig de dentro do widget: GETs com a sessão do usuário logado (mesma origem, sem
 * guardar senha em lugar nenhum) e a ponte com o Fluig Hubble pelo dataset dsHubble (o token do Fluig Hubble fica
 * no Cadastro de Serviços do Fluig, no servidor; nunca chega ao navegador).
 */
import type { FluigGet } from "@/modules/inspector/dataset-fetch";

type DatasetFactoryApi = {
  createConstraint(field: string, initial: string, final: string, type: unknown): unknown;
  getDataset(
    name: string,
    fields: string[] | null,
    constraints: unknown[] | null,
    order: string[] | null,
    callbacks: { success: (data: { values?: Record<string, unknown>[] }) => void; error: (jqXHR: unknown, status: string, error: string) => void },
  ): void;
};

declare const DatasetFactory: DatasetFactoryApi;
declare const ConstraintType: { MUST: unknown };
declare const WCMAPI: { isAdmin(): boolean; getServerURL(): string; userCode?: string; getUserCode?(): string };

/** Endereço do portal (vazio = mesma origem). */
export const serverUrl = () => (typeof WCMAPI !== "undefined" && WCMAPI.getServerURL ? WCMAPI.getServerURL() : "");

/** Código do usuário logado (separa a análise guardada no navegador por usuário). */
export function currentUserCode(): string {
  try {
    if (typeof WCMAPI === "undefined") return "";
    return String((WCMAPI.getUserCode ? WCMAPI.getUserCode() : WCMAPI.userCode) ?? "");
  } catch {
    return "";
  }
}

/** Administrador da plataforma (WCMAPI.isAdmin, chamada síncrona: guardar o resultado). */
let adminCache: boolean | null = null;
export function isFluigAdmin(): boolean {
  if (adminCache === null) {
    try {
      adminCache = typeof WCMAPI !== "undefined" ? WCMAPI.isAdmin() === true : false;
    } catch {
      adminCache = false;
    }
  }
  return adminCache;
}

async function getJson(path: string): Promise<{ status: number; json: unknown }> {
  const res = await fetch(`${serverUrl()}${path}`, { credentials: "same-origin", headers: { Accept: "application/json" } });
  const text = await res.text();
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status: res.status, json };
}

/** O mesmo contrato do transporte do servidor do Fluig Hubble (dataset-fetch.ts), com a sessão do navegador. */
export const fluigGet: FluigGet = async (paths) => {
  try {
    return await Promise.all(paths.map(getJson));
  } catch {
    return { error: "Não foi possível falar com o Fluig. Recarregue a página e tente de novo." };
  }
};

/**
 * Chama o Fluig Hubble pelo dataset dsHubble (ação + payload JSON). A resposta vem na coluna RESULT (JSON
 * do Fluig Hubble) ou ERROR (mensagem).
 */
export function callHubble<T = Record<string, unknown>>(acao: string, payload?: unknown): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  return new Promise((resolve) => {
    if (typeof DatasetFactory === "undefined") {
      resolve({ ok: false, error: "O Fluig não carregou a biblioteca de datasets (vcXMLRPC.js)." });
      return;
    }
    const constraints: unknown[] = [DatasetFactory.createConstraint("acao", acao, acao, ConstraintType.MUST)];
    if (payload !== undefined) {
      const json = JSON.stringify(payload);
      constraints.push(DatasetFactory.createConstraint("payload", json, json, ConstraintType.MUST));
    }
    DatasetFactory.getDataset("dsHubble", null, constraints, null, {
      success: (data) => {
        const row = data?.values?.[0] ?? {};
        if (row.ERROR) {
          resolve({ ok: false, error: String(row.ERROR) });
          return;
        }
        try {
          const body = JSON.parse(String(row.RESULT ?? "")) as { ok?: boolean; error?: string } & T;
          if (body.ok === false) resolve({ ok: false, error: body.error ?? "O Fluig Hubble recusou o pedido." });
          else resolve({ ok: true, data: body });
        } catch {
          resolve({ ok: false, error: "Resposta inesperada do Fluig Hubble. Confira o dataset dsHubble e o serviço hubble." });
        }
      },
      error: () => resolve({ ok: false, error: "Falha ao chamar o dataset dsHubble. Confira se ele existe neste Fluig." }),
    });
  });
}
