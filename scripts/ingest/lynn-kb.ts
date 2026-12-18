/**
 * Sincroniza a base de conhecimento do Hubble (Supabase) com uma base no LYNN, para a busca
 * semântica do assistente. O Supabase continua sendo a fonte; o LYNN recebe uma cópia.
 *
 * - Cada kb_documents vira um arquivo "hubble-<id>.md" com a tag "hubble" e "h-<hash>" do conteúdo.
 * - Só reenvia o que mudou; remove do LYNN o que saiu da base local.
 * - Cria (ou atualiza) a base "Hubble – documentação Fluig", treina e publica.
 * - Nunca mexe em documentos ou bases que não são do Hubble (o projeto é compartilhado).
 *
 * Uso: npm run ingest -- --source=lynn-kb [--dry-run] [--limit=N]
 * Chave: LYNN_KB_ADMIN_KEY (kb:read/create/update/delete) ou, na falta dela, LYNN_API_KEY.
 * Segredo do modelo de embeddings: LYNN_KB_SECRET (padrão "BASE", segredo já existente no projeto).
 *
 * Base própria (ex.: "Hubble v2") sem tocar na original: LYNN_KB_NAME + LYNN_KB_DOC_PREFIX
 * (arquivos "<prefixo>-<id>.md" com a tag <prefixo>). Na criação, LYNN_KB_CONFIG_FROM=<id de outra base>
 * copia a configuração dela (modelos, recortes, índice, top_k...), trocando só o segredo.
 */
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readLynnConfig, type LynnConfig } from "../../src/modules/assistant/lynn-core";
import { composeKbDocument, documentIdFromName, kbApiBase, kbDocName, readKbId, readKbIdentity } from "../../src/modules/assistant/lynn-kb-core";

const PAGE = 1000;
const UPLOAD_PAUSE_MS = Number(process.env.LYNN_KB_UPLOAD_PAUSE_MS ?? 250);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const hash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 16);

type RemoteDoc = { id: string; name: string; tags: string[] };
type KbInfo = { id: string; name?: string; status?: string; last_state?: string; documents?: string[]; config?: Record<string, unknown>; trained_at?: string | null };

class KbApi {
  private base: string;
  constructor(
    private config: LynnConfig,
    private key: string,
    private tag: string,
  ) {
    this.base = kbApiBase(config);
  }
  private headers(extra: Record<string, string> = {}) {
    return { "X-Dta-Api-Key": this.key, "x-dta-project": this.config.project, Accept: "application/json", ...extra };
  }
  /** Repete em 429/5xx com espera crescente. Nunca registra a chave. */
  async request<T>(method: string, path: string, body?: unknown, attempt = 0): Promise<{ status: number; data: T }> {
    let res: Response;
    try {
      res = await fetch(`${this.base}${path}`, {
        method,
        headers: this.headers(body !== undefined ? { "Content-Type": "application/json" } : {}),
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(120_000),
        redirect: "manual",
      });
    } catch (error) {
      // Queda de rede: espera e tenta de novo (o script pode rodar por muitos minutos).
      if (attempt < 5) {
        console.log(`  rede instável (${(error as Error).message}); nova tentativa em ${5 * 2 ** attempt} s`);
        await sleep(5000 * 2 ** attempt);
        return this.request(method, path, body, attempt + 1);
      }
      throw error;
    }
    if ((res.status === 429 || res.status >= 500) && attempt < 5) {
      await sleep(5000 * 2 ** attempt);
      return this.request(method, path, body, attempt + 1);
    }
    const text = await res.text();
    let data: unknown = text;
    try {
      data = JSON.parse(text);
    } catch {
      /* texto */
    }
    if (res.status >= 400) {
      const message = typeof data === "object" && data && "message" in data ? String((data as { message: unknown }).message) : text.slice(0, 200);
      throw new Error(`${method} ${path.replace(/[0-9a-f-]{36}/g, "<id>")} respondeu HTTP ${res.status}: ${message}`);
    }
    return { status: res.status, data: data as T };
  }
  async upload(name: string, content: string, tags: string[], attempt = 0): Promise<RemoteDoc> {
    const form = new FormData();
    form.append("file", new Blob([content], { type: "text/markdown" }), name);
    for (const t of tags) form.append("tags", t);
    let res: Response;
    try {
      res = await fetch(`${this.base}/documents/`, { method: "POST", headers: this.headers(), body: form, signal: AbortSignal.timeout(120_000), redirect: "manual" });
    } catch (error) {
      if (attempt < 5) {
        await sleep(5000 * 2 ** attempt);
        return this.upload(name, content, tags, attempt + 1);
      }
      throw error;
    }
    if ((res.status === 429 || res.status >= 500) && attempt < 5) {
      await sleep(5000 * 2 ** attempt);
      return this.upload(name, content, tags, attempt + 1);
    }
    if (res.status >= 400) throw new Error(`upload ${name} respondeu HTTP ${res.status}`);
    return (await res.json()) as RemoteDoc;
  }
  async listHubbleDocs(): Promise<RemoteDoc[]> {
    const out: RemoteDoc[] = [];
    for (let offset = 0; ; offset += PAGE) {
      const { data } = await this.request<RemoteDoc[]>("GET", `/documents/?limit=${PAGE}&offset=${offset}`);
      const page = Array.isArray(data) ? data : [];
      out.push(...page.filter((d) => documentIdFromName(d.name, this.tag) && (d.tags ?? []).includes(this.tag)));
      if (page.length < PAGE) break;
    }
    return out;
  }
}

async function fetchAll<T>(query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1);
    if (error) throw new Error(`Falha ao ler a base local: ${JSON.stringify(error)}`);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

/** Espera o treino terminar (status diferente de Pending/Running). */
async function waitTrained(api: KbApi, kbId: string, maxMinutes = 40): Promise<KbInfo> {
  const deadline = Date.now() + maxMinutes * 60_000;
  for (;;) {
    const { data } = await api.request<KbInfo>("GET", `/knowledge-bases/${kbId}`);
    if (data.status !== "Pending" && data.status !== "Running") return data;
    if (Date.now() > deadline) throw new Error("O treino da base passou do tempo limite; confira no LYNN Builder.");
    await sleep(10_000);
  }
}

/** Espera a versão publicada ficar ativa (a busca do app usa a versão principal). */
async function waitPublished(api: KbApi, kbId: string, maxMinutes = 40): Promise<void> {
  const deadline = Date.now() + maxMinutes * 60_000;
  type Version = { id: string; status?: string; is_main?: boolean; enabled?: boolean; version?: number };
  for (;;) {
    const { data } = await api.request<Version[]>("GET", `/knowledge-bases/${kbId}/versions`);
    const list = Array.isArray(data) ? data : [];
    // A publicação cria uma versão nova; a busca do app usa a versão PRINCIPAL.
    const latest = [...list].sort((a, b) => (b.version ?? 0) - (a.version ?? 0))[0];
    if (latest && latest.status !== "Pending" && latest.status !== "Running") {
      if (latest.status && !/complet|sucesso|success/i.test(latest.status)) throw new Error(`A publicação terminou com status ${latest.status}.`);
      if (!latest.is_main) {
        await api.request("PUT", `/knowledge-bases/${kbId}/versions/${latest.id}`, { is_main: true, enabled: true });
        const { data: after } = await api.request<Version[]>("GET", `/knowledge-bases/${kbId}/versions`);
        const now = (Array.isArray(after) ? after : []).find((v) => v.id === latest.id);
        if (!now?.is_main) throw new Error("A versão foi publicada, mas não ficou como principal. Defina-a como principal no LYNN Builder.");
      }
      console.log(`  versão ${latest.version ?? "?"} publicada e definida como principal.`);
      return;
    }
    if (Date.now() > deadline) throw new Error("A publicação passou do tempo limite; confira no LYNN Builder.");
    await sleep(10_000);
  }
}

export async function syncLynnKb(db: SupabaseClient | null, options: { limit?: number; dryRun: boolean }) {
  const cfg = readLynnConfig();
  if (!cfg.ok) throw new Error(cfg.error);
  const key = process.env.LYNN_KB_ADMIN_KEY?.trim() || cfg.config.apiKey;
  const secret = process.env.LYNN_KB_SECRET?.trim() || "BASE";
  const who = readKbIdentity();
  if (!who.ok) throw new Error(who.error);
  const { name: KB_NAME, description: KB_DESCRIPTION, prefix: tag } = who.identity;
  const reader = db ?? (await import("./lib/db")).getAdminClient();
  const api = new KbApi(cfg.config, key, tag);
  console.log(`Base no LYNN: "${KB_NAME}" (arquivos ${tag}-*.md, segredo ${secret}).`);
  // Confere antes de enviar qualquer arquivo: LYNN_KB_ID precisa ser desta base.
  const configuredKbId = readKbId();
  if (configuredKbId) {
    const { data: target } = await api.request<KbInfo>("GET", `/knowledge-bases/${configuredKbId}`);
    if (target.name !== KB_NAME) throw new Error(`LYNN_KB_ID aponta para a base "${target.name}", não para "${KB_NAME}". Nada foi alterado.`);
  }
  // Configuração a copiar na criação (LYNN_KB_CONFIG_FROM): só o segredo muda.
  let templateConfig: Record<string, unknown> | null = null;
  const configFrom = process.env.LYNN_KB_CONFIG_FROM?.trim();
  if (configFrom) {
    const { data: template } = await api.request<KbInfo>("GET", `/knowledge-bases/${encodeURIComponent(configFrom)}`);
    if (!template.config || typeof template.config !== "object") throw new Error("LYNN_KB_CONFIG_FROM: a base de origem não tem configuração legível.");
    templateConfig = template.config;
    console.log(`Configuração copiada de "${template.name}": ${JSON.stringify({ ...templateConfig, dta_secret: secret })}`);
  }

  // 1. Base local: documentos e trechos em ordem.
  const docs = await fetchAll<{ id: string; url: string; title: string | null }>((a, b) => reader.from("kb_documents").select("id, url, title").order("id").range(a, b));
  const chunks = await fetchAll<{ document_id: string; chunk_index: number; content: string }>((a, b) =>
    reader.from("kb_chunks").select("document_id, chunk_index, content").order("document_id").order("chunk_index").range(a, b),
  );
  const byDoc = new Map<string, string[]>();
  for (const c of chunks) {
    const list = byDoc.get(c.document_id) ?? [];
    list.push(c.content);
    byDoc.set(c.document_id, list);
  }
  const local = docs
    .filter((d) => (byDoc.get(d.id)?.length ?? 0) > 0)
    .map((d) => {
      const content = composeKbDocument({ title: d.title, url: d.url, chunks: byDoc.get(d.id)! });
      return { id: d.id.toLowerCase(), content, tag: `h-${hash(content)}` };
    });

  // 2. O que já está no LYNN. A listagem paginada não garante ordem estável, então soma os
  // documentos que a base do Hubble já usa (consultados pelo id) e remove repetidos.
  const listed = await api.listHubbleDocs();
  const existingKbId = readKbId();
  const inKb: RemoteDoc[] = [];
  if (existingKbId) {
    const { data: current } = await api.request<KbInfo>("GET", `/knowledge-bases/${existingKbId}`).catch(() => ({ data: {} as KbInfo }));
    const ids = current.documents ?? [];
    for (let i = 0; i < ids.length; i += 100) {
      const { data } = await api.request<RemoteDoc[]>("GET", `/documents/?filter=${ids.slice(i, i + 100).join(",")}&limit=100`);
      inKb.push(...(Array.isArray(data) ? data : []).filter((d) => documentIdFromName(d.name, tag) && (d.tags ?? []).includes(tag)));
    }
  }
  const remote = [...new Map([...inKb, ...listed].map((d) => [d.id, d])).values()];
  const remoteByLocal = new Map<string, RemoteDoc[]>();
  for (const r of remote) {
    const id = documentIdFromName(r.name, tag)!;
    remoteByLocal.set(id, [...(remoteByLocal.get(id) ?? []), r]);
  }
  const keep: string[] = [];
  const toUpload: typeof local = [];
  for (const l of local) {
    const current = (remoteByLocal.get(l.id) ?? []).find((r) => (r.tags ?? []).includes(l.tag));
    if (current) keep.push(current.id);
    else toUpload.push(l);
  }
  const keepSet = new Set(keep);
  const limited = options.limit ? toUpload.slice(0, options.limit) : toUpload;
  console.log(`Base local: ${local.length} documentos. No LYNN: ${remote.length} do Hubble (${keep.length} atualizados).`);
  console.log(`A enviar agora: ${limited.length} de ${toUpload.length} novos ou alterados.`);
  if (options.dryRun) return;

  // 3. Envia os novos/alterados.
  const uploaded: string[] = [];
  for (let i = 0; i < limited.length; i++) {
    const l = limited[i];
    const doc = await api.upload(kbDocName(l.id, tag), l.content, [tag, l.tag]);
    uploaded.push(doc.id);
    if ((i + 1) % 50 === 0 || i + 1 === limited.length) console.log(`  enviados ${i + 1}/${limited.length}`);
    if (UPLOAD_PAUSE_MS > 0) await sleep(UPLOAD_PAUSE_MS);
  }
  // Com --limit, documentos ainda não reenviados mantêm a versão antiga na base.
  const pendingIds = new Set(toUpload.slice(limited.length).map((l) => l.id));
  const stillOld = remote.filter((r) => !keepSet.has(r.id) && pendingIds.has(documentIdFromName(r.name, tag)!)).map((r) => r.id);
  const documents = [...keep, ...uploaded, ...stillOld];

  // 4. Cria ou atualiza a base só com documentos do Hubble.
  let kbId = readKbId();
  if (!kbId) {
    const { data: list } = await api.request<KbInfo[]>("GET", "/knowledge-bases/");
    kbId = (Array.isArray(list) ? list : []).find((k) => k.name === KB_NAME)?.id ?? null;
  }
  let changed = uploaded.length > 0;
  if (!kbId) {
    const { data } = await api.request<KbInfo>("POST", "/knowledge-bases/", {
      name: KB_NAME,
      description: KB_DESCRIPTION,
      documents,
      config: templateConfig ? { ...templateConfig, dta_secret: secret } : { dta_secret: secret, chunk_size: 512, chunk_overlap: 50, top_k: 6 },
    });
    kbId = data.id;
    changed = true;
    console.log(`Base criada: ${kbId}`);
  } else {
    const { data: current } = await api.request<KbInfo>("GET", `/knowledge-bases/${kbId}`);
    if (current.name !== KB_NAME) throw new Error(`LYNN_KB_ID aponta para a base "${current.name}", que não é do Hubble. Nada foi alterado.`);
    const before = new Set(current.documents ?? []);
    if (before.size !== documents.length || documents.some((d) => !before.has(d))) changed = true;
    if (changed) await api.request("PUT", `/knowledge-bases/${kbId}`, { name: KB_NAME, description: KB_DESCRIPTION, documents });
    if (current.status === "Failed" || current.status === "Outdated") changed = true;
  }

  // 5. Treina (se algo mudou ou o treino anterior não terminou bem) e publica.
  // Um treino já em andamento (execução anterior interrompida) é aguardado em vez de reiniciado.
  if (process.env.LYNN_KB_FORCE === "1") changed = true;
  const { data: state } = await api.request<KbInfo>("GET", `/knowledge-bases/${kbId}`);
  // "Pending" sem trained_at é base que nunca treinou (recém-criada): não há o que esperar, só treinar.
  const neverTrained = state.status === "Pending" && !state.trained_at;
  if (neverTrained) changed = true;
  else if (state.status === "Pending" || state.status === "Running") {
    console.log("Treino anterior ainda em andamento; aguardando...");
    await waitTrained(api, kbId!);
  }
  // O treino anterior pode ter começado antes da lista de documentos atual: treina de novo se mudou.
  if (changed) {
    console.log("Treinando a base (pode levar alguns minutos)...");
    await api.request("POST", `/knowledge-bases/${kbId}/train`);
  }
  const trained = await waitTrained(api, kbId!);
  if (trained.status !== "Completed") throw new Error(`O treino terminou com status ${trained.status}: ${trained.last_state ?? ""}`);
  const { data: versions } = await api.request<{ is_main?: boolean }[]>("GET", `/knowledge-bases/${kbId}/versions`);
  const hasMain = (Array.isArray(versions) ? versions : []).some((v) => v.is_main);
  if (changed || !hasMain) {
    console.log("Publicando...");
    await api.request("POST", `/knowledge-bases/${kbId}/publish`);
    await waitPublished(api, kbId!);
  } else {
    console.log("Nada mudou: a base publicada continua valendo.");
  }

  // 6. Remove do LYNN os arquivos do Hubble que saíram da base (depois que a base nova já vale).
  const inUse = new Set(documents);
  const obsolete = remote.filter((r) => !inUse.has(r.id));
  for (const r of obsolete) {
    try {
      await api.request("DELETE", `/documents/${r.id}`);
    } catch (error) {
      // Já removido (a listagem paginada do LYNN pode repetir itens): segue.
      if (!/HTTP 404/.test((error as Error).message)) throw error;
    }
  }
  if (obsolete.length) console.log(`Removidos ${obsolete.length} arquivos antigos do Hubble no LYNN.`);

  console.log(`\nPronto. LYNN_KB_ID=${kbId}`);
  if (!readKbId()) console.log("Coloque esse valor em LYNN_KB_ID no .env e na Vercel para ligar a busca semântica no app.");
}
