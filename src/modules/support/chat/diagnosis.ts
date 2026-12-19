export type Confidence = "alta" | "media" | "baixa";

export type ParsedDiagnosis = {
  /** Texto antes da primeira seção (ex.: aviso de evidência insuficiente). */
  intro: string;
  cause: string;
  confidence: Confidence | null;
  evidence: string;
  next: string;
};

const SECTION = /\*\*\s*(Causa prov[aá]vel|Evid[eê]ncias?|Pr[oó]ximos? passos?)\s*:?\s*\*\*\s*:?/gi;

/** Título de outro problema ("### 2. ..." ou "**2. ...**" no começo da linha). */
const HEADING = /^(?:#{1,6}\s+\S|\s*\*\*\d+[.)]\s)/m;

/** O rótulo abre a linha (não está dentro de um item de lista, como "- **Próximo passo:** ..."). */
function atLineStart(text: string, index: number): boolean {
  const lineStart = text.lastIndexOf("\n", index - 1) + 1;
  return text.slice(lineStart, index).trim() === "";
}

/**
 * Reconhece a resposta no formato de diagnóstico pedido no prompt (Causa provável, Confiança,
 * Evidências, Próximo passo). Devolve null quando o texto não segue esse formato, para a tela
 * mostrar o Markdown normal: respostas simples e também as que listam vários problemas (um
 * diagnóstico por problema), em que separar em blocos juntaria os problemas seguintes no último bloco.
 */
export function parseDiagnosis(text: string): ParsedDiagnosis | null {
  const marks = [...text.matchAll(SECTION)].filter((m) => atLineStart(text, m.index ?? 0));
  if (marks.length < 2) return null;
  // Cada bloco aparece uma vez; título de outro problema depois do primeiro bloco = vários problemas.
  const kinds = marks.map((m) => (/^causa/i.test(m[1]) ? "cause" : /^evid/i.test(m[1]) ? "evidence" : "next"));
  if (new Set(kinds).size !== kinds.length) return null;
  if (HEADING.test(text.slice(marks[0].index ?? 0))) return null;

  const kind = (label: string) => (/^causa/i.test(label) ? "cause" : /^evid/i.test(label) ? "evidence" : "next");
  const parts: Record<"cause" | "evidence" | "next", string> = { cause: "", evidence: "", next: "" };
  marks.forEach((m, i) => {
    const start = (m.index ?? 0) + m[0].length;
    const end = i + 1 < marks.length ? (marks[i + 1].index ?? text.length) : text.length;
    const k = kind(m[1]);
    parts[k] = `${parts[k]}${parts[k] ? "\n" : ""}${text.slice(start, end).trim()}`;
  });
  if (!parts.cause) return null;

  let confidence: Confidence | null = null;
  const conf = /confian[çc]a\s*:?\s*\**\s*:?\s*\**\s*(alta|m[eé]dia|baixa)/i.exec(text);
  if (conf) {
    const v = conf[1].toLowerCase();
    confidence = v === "alta" ? "alta" : v === "baixa" ? "baixa" : "media";
  }
  // Remove a linha de confiança do corpo da causa (vira selo).
  const cause = parts.cause
    .replace(/^[-*\s]*\**\s*confian[çc]a\s*:?\s*\**\s*:?\s*\**\s*(alta|m[eé]dia|baixa)\**[.\s]*$/gim, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return {
    intro: text.slice(0, marks[0].index ?? 0).trim(),
    cause,
    confidence,
    evidence: parts.evidence,
    next: parts.next,
  };
}
