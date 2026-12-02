/**
 * Ingestão das Agent Skills oficiais da TOTVS para o Fluig (github.com/totvs/fluig-agent-skills,
 * licença MIT). É o material público da própria TOTVS sobre desenvolvimento de customizações:
 * widgets, layouts, formulários, datasets, eventos de processo, Style Guide e convenções.
 *
 * Importa só o conhecimento ("o que é" em context/ e o "como fazer" de cada skill em
 * skills/<nome>/SKILL.md e suas referências). Ficam de fora os arquivos de instrução para agentes
 * (AGENTS.md, CLAUDE.md), CI, exemplos de código e o README.
 *
 * Testado pela TOTVS no Fluig 2.0 (Voyager) ou superior: cada trecho leva esse aviso.
 */
import { fetchJson, fetchText } from "./lib/http";
import type { ParsedDocument, ParseResult, SourceDefinition } from "./lib/types";

const OWNER = "totvs";
const REPO = "fluig-agent-skills";
const BRANCH = "main";
const MAX_CHUNK = 1800;

export const FLUIG_SKILLS_SOURCE: SourceDefinition = {
  slug: "fluig-agent-skills",
  name: "Fluig Agent Skills (TOTVS, GitHub)",
  kind: "docs",
  url: `https://github.com/${OWNER}/${REPO}`,
};

type TreeItem = { path: string; type: "blob" | "tree"; size?: number };

/** Arquivos de conhecimento: context/*.md e o conteúdo das skills (SKILL.md e referências .md). */
export function isKnowledgeFile(path: string): boolean {
  if (!path.endsWith(".md")) return false;
  if (path.startsWith("context/")) return true;
  if (path.startsWith("skills/")) return !/(^|\/)(README|CHANGELOG)\.md$/i.test(path);
  return false;
}

/** Remove o frontmatter YAML e devolve name/description, quando houver. */
export function parseFrontmatter(markdown: string): { body: string; name?: string; description?: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(markdown);
  if (!m) return { body: markdown };
  const field = (key: string) => {
    const line = new RegExp(`^${key}:\\s*(.+)$`, "m").exec(m[1]);
    return line ? line[1].trim().replace(/^["']|["']$/g, "") : undefined;
  };
  return { body: markdown.slice(m[0].length), name: field("name"), description: field("description") };
}

/** Título legível do documento: o primeiro "# " do arquivo, senão o nome da skill ou do arquivo. */
function titleOf(path: string, body: string, skillName?: string): string {
  const h1 = /^#\s+(.+)$/m.exec(body)?.[1]?.trim();
  if (h1) return h1;
  if (skillName) return skillName;
  return path.split("/").pop()!.replace(/\.md$/, "");
}

/**
 * Quebra por títulos (## e ###) e, se ainda grande, por parágrafos. Blocos de código não são
 * cortados no meio quando cabem no limite.
 */
export function splitMarkdown(body: string): { heading: string[]; text: string }[] {
  const out: { heading: string[]; text: string }[] = [];
  const lines = body.split(/\r?\n/);
  let h2 = "";
  let h3 = "";
  let buffer: string[] = [];
  let inCode = false;

  const flush = () => {
    const text = buffer.join("\n").trim();
    buffer = [];
    if (!text) return;
    const heading = [h2, h3].filter(Boolean);
    if (text.length <= MAX_CHUNK) {
      out.push({ heading, text });
      return;
    }
    let part = "";
    for (const block of text.split(/\n{2,}/)) {
      if (part && part.length + block.length > MAX_CHUNK) {
        out.push({ heading, text: part.trim() });
        part = "";
      }
      part += `${block}\n\n`;
    }
    if (part.trim()) out.push({ heading, text: part.trim() });
  };

  for (const line of lines) {
    if (/^```/.test(line)) inCode = !inCode;
    if (!inCode && /^##\s+/.test(line) && !/^###/.test(line)) {
      flush();
      h2 = line.replace(/^##\s+/, "").trim();
      h3 = "";
      continue;
    }
    if (!inCode && /^###\s+/.test(line)) {
      flush();
      h3 = line.replace(/^###\s+/, "").trim();
      continue;
    }
    if (!inCode && /^#\s+/.test(line)) continue; // título do arquivo já vai no prefixo
    buffer.push(line);
  }
  flush();
  return out;
}

export async function ingestFluigSkills(limit?: number): Promise<ParseResult> {
  const warnings: string[] = [];
  const tree = await fetchJson<{ tree: TreeItem[]; truncated?: boolean }>(
    `https://api.github.com/repos/${OWNER}/${REPO}/git/trees/${BRANCH}?recursive=1`,
  );
  if (tree.truncated) warnings.push("A árvore do repositório veio truncada pela API do GitHub; alguns arquivos podem ter ficado de fora.");

  const files = tree.tree.filter((t) => t.type === "blob" && isKnowledgeFile(t.path)).map((t) => t.path).sort();
  const selected = limit ? files.slice(0, limit) : files;

  const documents: ParsedDocument[] = [];
  for (const path of selected) {
    let raw: string;
    try {
      raw = await fetchText(`https://raw.githubusercontent.com/${OWNER}/${REPO}/${BRANCH}/${path}`);
    } catch (error) {
      warnings.push(`${path}: ${(error as Error).message}`);
      continue;
    }
    const { body, name, description } = parseFrontmatter(raw);
    const skill = path.startsWith("skills/") ? path.split("/")[1] : null;
    const title = `Fluig Agent Skills › ${skill ? `${skill} › ` : ""}${titleOf(path, body, name)}`;
    const url = `https://github.com/${OWNER}/${REPO}/blob/${BRANCH}/${path}`;
    const intro = description ? `${description}\n\n` : "";

    const chunks = splitMarkdown(`${intro}${body}`).map(({ heading, text }) => ({
      headingPath: [title, ...heading],
      content: `${[title, ...heading].join(" › ")}\n(Material oficial TOTVS, testado no Fluig 2.0 ou superior.)\n\n${text}`,
    }));
    if (chunks.length === 0) continue;
    documents.push({ sourceSlug: FLUIG_SKILLS_SOURCE.slug, url, title, chunks });
  }

  return { entries: [], warnings, sources: [FLUIG_SKILLS_SOURCE], documents };
}
