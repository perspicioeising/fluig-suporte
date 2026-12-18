/**
 * Base de Conhecimento do LYNN (busca semântica) como reforço da busca por palavras-chave do Hubble.
 *
 * Fonte: OpenAPI pública da API de KB do LYNN ({base}/api/kb/openapi.json):
 *   POST /api/kb/projects/{project}/knowledge-bases/{kb_id}/search   (escopo kb:run)
 *   Corpo: { content, data: { top_k } }
 *   Resposta: [{ node: { text, extra_info: { filename, ... } }, score }]  (NodeWithScore)
 *
 * A base do Hubble no LYNN é uma cópia da base do Supabase: cada documento vira um arquivo
 * "hubble-<id do kb_documents>.md" (numa base própria, "<prefixo>-<id>.md", ex.: "hubblev2-..."). Pelo nome do arquivo o resultado volta para o documento local,
 * que tem a URL oficial e o vínculo com o catálogo (as citações continuam funcionando).
 *
 * Sem `server-only`: o script de ingestão usa as mesmas funções.
 */
import * as z from "zod";
import { ID_RE, runUrl, type LynnConfig, type LynnTransport } from "./lynn-core";

/** Prefixo (e tag) dos arquivos da base original. Outras bases do Hubble usam "hubble<sufixo>". */
export const KB_TAG = "hubble";
export const KB_DEFAULT_NAME = "Hubble – documentação Fluig";
export const KB_DEFAULT_DESCRIPTION =
  "Cópia da base de conhecimento do Hubble (documentação oficial do Fluig) para busca semântica. Gerada pelo script de ingestão; não editar à mão.";
const PREFIX_RE = /^hubble[a-z0-9]{0,20}$/;
const DOC_NAME_RE = /^(hubble[a-z0-9]{0,20})-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.md$/i;

/** Nome do arquivo no LYNN para um documento da base local. */
export function kbDocName(documentId: string, prefix: string = KB_TAG): string {
  return `${prefix}-${documentId}.md`;
}

/**
 * Id do documento local a partir do nome do arquivo no LYNN (null se não for do Hubble).
 * Com `prefix`, só aceita arquivos daquela base (ex.: "hubble" não pega "hubblev2-...").
 */
export function documentIdFromName(name: unknown, prefix?: string): string | null {
  if (typeof name !== "string") return null;
  const m = DOC_NAME_RE.exec(name.trim());
  if (!m || (prefix !== undefined && m[1].toLowerCase() !== prefix)) return null;
  return m[2].toLowerCase();
}

type Env = Record<string, string | undefined>;

export type KbIdentity = { name: string; description: string; prefix: string };

/**
 * Qual base do LYNN o script de ingestão mantém. Padrão = a base original. Uma base nova
 * (LYNN_KB_NAME) precisa de prefixo próprio (LYNN_KB_DOC_PREFIX) para nunca mexer nos arquivos
 * da original, que outros projetos continuam usando.
 */
export function readKbIdentity(env: Env = process.env): { ok: true; identity: KbIdentity } | { ok: false; error: string } {
  const name = env.LYNN_KB_NAME?.trim() || KB_DEFAULT_NAME;
  const prefix = env.LYNN_KB_DOC_PREFIX?.trim().toLowerCase() || KB_TAG;
  const description = env.LYNN_KB_DESCRIPTION?.trim() || KB_DEFAULT_DESCRIPTION;
  if (!PREFIX_RE.test(prefix)) return { ok: false, error: 'LYNN_KB_DOC_PREFIX inválido: use "hubble" seguido de letras minúsculas ou números (ex.: hubblev2).' };
  if ((name === KB_DEFAULT_NAME) !== (prefix === KB_TAG)) {
    return { ok: false, error: "Base nova precisa de LYNN_KB_NAME e LYNN_KB_DOC_PREFIX próprios (os dois); a original usa os dois padrões." };
  }
  return { ok: true, identity: { name, description, prefix } };
}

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
