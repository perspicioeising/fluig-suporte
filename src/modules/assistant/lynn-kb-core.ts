/**
 * Base de Conhecimento do LYNN (busca semântica) como reforço da busca por palavras-chave do Hubble.
 *
 * Fonte: OpenAPI pública da API de KB do LYNN ({base}/api/kb/openapi.json):
 *   POST /api/kb/projects/{project}/knowledge-bases/{kb_id}/search   (escopo kb:run)
 *   Corpo: { content, data: { top_k } }
 *   Resposta: [{ node: { text, extra_info: { filename, ... } }, score }]  (NodeWithScore)
 *
 * A base do Hubble no LYNN é uma cópia da base do Supabase: cada documento vira um arquivo
 * "hubble-<id do kb_documents>.md". Pelo nome do arquivo o resultado volta para o documento local,
 * que tem a URL oficial e o vínculo com o catálogo (as citações continuam funcionando).
 *
 * Sem `server-only`: o script de ingestão usa as mesmas funções.
 */
import * as z from "zod";
import { ID_RE, runUrl, type LynnConfig, type LynnTransport } from "./lynn-core";

export const KB_DOC_PREFIX = "hubble-";
export const KB_TAG = "hubble";
const DOC_NAME_RE = /^hubble-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.md$/i;

/** Nome do arquivo no LYNN para um documento da base local. */
export function kbDocName(documentId: string): string {
  return `${KB_DOC_PREFIX}${documentId}.md`;
}

/** Id do documento local a partir do nome do arquivo no LYNN (null se não for do Hubble). */
export function documentIdFromName(name: unknown): string | null {
  if (typeof name !== "string") return null;
  const m = DOC_NAME_RE.exec(name.trim());
  return m ? m[1].toLowerCase() : null;
}

type Env = Record<string, string | undefined>;

/** Id da base no LYNN (LYNN_KB_ID). Ausente ou inválido = busca semântica desligada. */
export function readKbId(env: Env = process.env): string | null {
  const id = env.LYNN_KB_ID?.trim();
  return id && ID_RE.test(id) ? id : null;
}

/** Endereço da API de KB (mesma organização da API de agentes). */
export function kbApiBase(config: LynnConfig): string {
  return `${config.baseUrl.origin}/api/kb/projects/${encodeURIComponent(config.project)}`;
}

export function kbSearchUrl(config: LynnConfig, kbId: string): URL {
  // Garante o mesmo destino validado da API de agentes (só muda o caminho).
  const url = new URL(`${kbApiBase(config)}/knowledge-bases/${encodeURIComponent(kbId)}/search`);
  if (url.origin !== runUrl(config).origin) throw new Error("Destino da KB diferente do LYNN configurado.");
  return url;
}

/** Conteúdo enviado ao LYNN para um documento: título e fonte no topo, depois os trechos. */
export function composeKbDocument(doc: { title: string | null; url: string; chunks: string[] }): string {
  const title = (doc.title ?? "").trim() || "Documentação";
  return `# ${title}\n\nFonte: ${doc.url}\n\n${doc.chunks.map((c) => c.trim()).filter(Boolean).join("\n\n")}\n`;
}

export type KbHit = { documentId: string; text: string; score: number };

const HitSchema = z.object({
  node: z.object({
    text: z.string().catch(""),
    extra_info: z.object({ filename: z.unknown() }).partial().nullish().catch(null),
    metadata: z.object({ filename: z.unknown() }).partial().nullish().catch(null),
  }),
  score: z.number().nullish().catch(null),
});

/** Lê a resposta da busca; ignora itens fora do formato ou de documentos que não são do Hubble. */
export function parseKbSearch(bodyText: string): KbHit[] {
  let raw: unknown;
  try {
    raw = JSON.parse(bodyText);
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  const hits: KbHit[] = [];
  for (const item of raw) {
    const parsed = HitSchema.safeParse(item);
    if (!parsed.success) continue;
    const { node, score } = parsed.data;
    const documentId = documentIdFromName(node.extra_info?.filename ?? node.metadata?.filename);
    if (!documentId || !node.text.trim()) continue;
    hits.push({ documentId, text: node.text, score: score ?? 0 });
  }
  return hits.sort((a, b) => b.score - a.score);
}

/** Busca semântica na base publicada. Falha de rede ou HTTP vira exceção (quem chama decide). */
export async function searchLynnKb(
  config: LynnConfig,
  transport: LynnTransport,
  input: { kbId: string; query: string; topK?: number; timeoutMs?: number; signal?: AbortSignal },
): Promise<KbHit[]> {
  const res = await transport({
    url: kbSearchUrl(config, input.kbId),
    headers: {
      "X-Dta-Api-Key": config.apiKey,
      "x-dta-project": config.project,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ content: input.query.slice(0, 2000), data: { top_k: input.topK ?? 6 } }),
    timeoutMs: input.timeoutMs ?? 8000,
    signal: input.signal,
  });
  if (res.status < 200 || res.status >= 300) throw new Error(`Busca na KB do LYNN respondeu HTTP ${res.status}`);
  return parseKbSearch(res.body);
}
