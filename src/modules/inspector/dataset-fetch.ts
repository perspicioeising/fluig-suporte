/**
 * Leitura dos datasets do Fluig, independente de quem faz o GET: no Fluig Hubble, a sessão do portal no
 * servidor (portalGetMany); no widget do Fluig, o fetch do navegador com a sessão do usuário. Código
 * puro (o transporte é injetado), para os dois lados terem exatamente o mesmo comportamento.
 */
import { datasetItemFrom, type DatasetItem } from "./dataset-scan";
import { fluigErrorMessage } from "./request";

export type FluigGetResult = { status: number; json: unknown };
/** Faz vários GETs (em paralelo) e devolve na mesma ordem; `null` = falha de rede/transporte. */
export type FluigGet = (paths: string[]) => Promise<FluigGetResult[] | { error: string }>;

/** Datasets por página na varredura com o código (a resposta do Fluig tem teto de 2 MB no Fluig Hubble). */
const PAGE_SIZE = 20;
/** Páginas lidas em paralelo por rodada. */
const PARALLEL = 3;
/** Teto da varredura (1.000 datasets customizados). */
const MAX_PAGES = 50;

const listPath = (page: number, withCode: boolean) =>
  `/dataset/api/v2/datasets?type=CUSTOM&pageSize=${PAGE_SIZE}&page=${page}${withCode ? "&expand=datasetImpl" : ""}`;

type Page = { items: Record<string, unknown>[]; hasNext: boolean };
export const pageOf = (json: unknown): Page => {
  const o = (json ?? {}) as { items?: unknown; hasNext?: unknown };
  return { items: Array.isArray(o.items) ? (o.items as Record<string, unknown>[]) : [], hasNext: o.hasNext === true };
};

/**
 * Varre os datasets customizados com o código. Página que falha (código grande demais, erro
 * pontual) é relida sem o código; esses datasets ficam para abrir um a um.
 */
export async function scanCustomDatasets(get: FluigGet): Promise<{ ok: true; items: DatasetItem[]; notes: string[] } | { ok: false; error: string }> {
  const items: DatasetItem[] = [];
  const notes: string[] = [];
  for (let page = 1; page <= MAX_PAGES; page += PARALLEL) {
    const pages = Array.from({ length: Math.min(PARALLEL, MAX_PAGES - page + 1) }, (_, k) => page + k);
    let res = await get(pages.map((p) => listPath(p, true)));
    let withCode = true;
    if ("error" in res || res.some((r) => r.status !== 200)) {
      res = await get(pages.map((p) => listPath(p, false)));
      withCode = false;
      if ("error" in res) {
        if (items.length === 0) return { ok: false, error: res.error };
        notes.push(`Leitura interrompida: ${res.error}`);
        break;
      }
      const bad = res.find((r) => r.status !== 200);
      if (bad) {
        if (items.length === 0) return { ok: false, error: fluigErrorMessage(bad.json, bad.status) };
        notes.push(`Leitura interrompida: ${fluigErrorMessage(bad.json, bad.status)}`);
        break;
      }
    }
    let more = true;
    for (const r of res) {
      const p = pageOf(r.json);
      for (const raw of p.items) {
        if (String(raw.type ?? "").toUpperCase() !== "CUSTOM") continue;
        const it = datasetItemFrom(raw, withCode ? undefined : "Código grande demais para a varredura: abra o dataset para carregar.");
        if (it && !items.some((x) => x.id === it.id)) items.push(it);
      }
      if (!p.hasNext || p.items.length === 0) more = false;
    }
    if (!more) break;
    if (page + PARALLEL > MAX_PAGES) notes.push(`Mostrando os primeiros ${items.length} datasets customizados (teto da varredura).`);
  }
  items.sort((a, b) => a.id.localeCompare(b.id));
  return { ok: true, items, notes };
}

/** Um dataset com o código, pelo código exato. */
export async function fetchDatasetRaw(get: FluigGet, datasetId: string): Promise<{ ok: true; raw: Record<string, unknown> } | { ok: false; error: string }> {
  const res = await get([`/dataset/api/v2/datasets?datasetId=${encodeURIComponent(datasetId)}&expand=datasetImpl`]);
  if ("error" in res) return { ok: false, error: res.error };
  const [r] = res;
  if (r.status !== 200) return { ok: false, error: fluigErrorMessage(r.json, r.status) };
  const raw = pageOf(r.json).items.find((x) => String(x.datasetId ?? "").toLowerCase() === datasetId.toLowerCase());
  if (!raw) return { ok: false, error: `Dataset ${datasetId} não encontrado neste ambiente.` };
  return { ok: true, raw };
}

export type DatasetVersion = { version: number; status: string | null; userName: string | null; updateTime: number | null };

/** Versões publicadas do dataset (quem alterou e quando), da mais nova para a mais antiga. */
export async function fetchDatasetHistory(get: FluigGet, datasetId: string): Promise<{ ok: true; versions: DatasetVersion[] } | { ok: false; error: string }> {
  const res = await get([`/dataset/api/v2/dataset-history?datasetId=${encodeURIComponent(datasetId)}&pageSize=50`]);
  if ("error" in res) return { ok: false, error: res.error };
  const [r] = res;
  if (r.status !== 200) return { ok: false, error: fluigErrorMessage(r.json, r.status) };
  const versions = pageOf(r.json)
    .items.map((v) => ({
      version: Number(v.version ?? 0),
      status: typeof v.status === "string" ? v.status : null,
      userName: typeof v.userName === "string" ? v.userName : null,
      updateTime: typeof v.updateTime === "number" ? v.updateTime : null,
    }))
    .sort((a, b) => b.version - a.version)
    .slice(0, 20);
  return { ok: true, versions };
}

export type DatasetInfo = { id: string; description: string | null; type: string | null; active: boolean };

/** Todos os datasets do ambiente (só metadados): customizados, de formulário e padrão do Fluig. */
export async function fetchDatasetList(get: FluigGet): Promise<{ ok: true; items: DatasetInfo[] } | { ok: false; error: string }> {
  const res = await get(["/dataset/api/v2/datasets?pageSize=1000"]);
  if ("error" in res) return { ok: false, error: res.error };
  const [r] = res;
  if (r.status !== 200) return { ok: false, error: fluigErrorMessage(r.json, r.status) };
  const items = pageOf(r.json)
    .items.map((d) => ({
      id: String(d.datasetId ?? ""),
      description: typeof d.datasetDescription === "string" && d.datasetDescription.trim() ? d.datasetDescription.trim() : null,
      type: typeof d.type === "string" ? d.type : null,
      active: d.active !== false,
    }))
    .filter((d) => d.id)
    .sort((a, b) => a.id.localeCompare(b.id));
  return { ok: true, items };
}

/** Campos do dataset (estrutura), para sugerir campos e filtros na consulta. */
export async function fetchDatasetFields(get: FluigGet, datasetId: string): Promise<{ ok: true; fields: { name: string; type: string | null }[] } | { ok: false; error: string }> {
  const res = await get([`/api/public/ecm/dataset/datasetStructure/${encodeURIComponent(datasetId)}`]);
  if ("error" in res) return { ok: false, error: res.error };
  const [r] = res;
  if (r.status !== 200) return { ok: false, error: fluigErrorMessage(r.json, r.status) };
  const fields = ((r.json as { content?: { fields?: { fieldName?: string; dataType?: string }[] } })?.content?.fields ?? [])
    .map((f) => ({ name: String(f.fieldName ?? ""), type: f.dataType ?? null }))
    .filter((f) => f.name && f.name !== "ID");
  return { ok: true, fields };
}
