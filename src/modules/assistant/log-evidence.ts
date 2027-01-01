/**
 * Log colado na pergunta do assistente: as mesmas peças da análise do server.log, para a busca não
 * se perder no ruído da linha (data, thread, IP, nomes de classe).
 *  - extrai as linhas e mensagens de erro (mesma normalização do índice de citações);
 *  - isola a CAUSA: o fim da cadeia de exceções ("…RemoteSolrException: Error from server at
 *    http://…: Error loading class 'solr.extraction.ExtractingRequestHandler'" → "Error loading
 *    class 'solr.extraction.ExtractingRequestHandler'");
 *  - aplica as regras de Problemas conhecidos (KNOWN_ISSUES) e monta buscas focadas.
 * Código puro.
 */
import { KNOWN_ISSUES, issueMatches, type KnownIssue } from "@/modules/support/known-issues";
import { extractLogLines, extractQuotedMessages, normalizeLogMessage } from "@/modules/support/log-citations";

export type LogEvidence = {
  messages: { level: string; message: string; norm: string }[];
  /** Causa de cada mensagem (fim da cadeia de exceções), sem URL. */
  causes: string[];
  issues: KnownIssue[];
  /** Consultas curtas para a busca por palavra-chave (as mais específicas primeiro). */
  queries: string[];
};

const URL = /\b[a-z][a-z0-9+.-]*:\/\/[^\s"'<>]+/gi;
/** Nome de classe Java com pacote (org.apache.solr...RemoteSolrException). */
const FQCN = /\b(?:[a-z_][\w$]*\.){2,}[A-Za-z_$][\w$]*\b/g;

/** O que vem depois da última exceção/URL da cadeia: é ali que o Fluig escreve a causa. */
export function causeOf(message: string): string {
  let t = message.replace(URL, " ").replace(/\s+/g, " ").trim();
  const parts = t.split(/\b[\w.$]*(?:Exception|Error)\s*:\s*/);
  const tail = parts.at(-1)?.trim() ?? "";
  t = tail.length >= 15 ? tail : t;
  // "Error from server at : causa" (a URL saiu): fica só a causa.
  t = t.replace(/^Error from server at\s*[:?]*\s*/i, "").replace(/^[\s:;,.?-]+/, "").trim();
  return t.slice(0, 200);
}

/**
 * Palavras úteis para a busca: sem números, IPs e pontuação. `keepClasses`: na causa, o nome
 * completo da classe (solr.extraction.ExtractingRequestHandler) é o que o artigo cita; no resto da
 * mensagem, fica só o nome curto (o pacote é ruído).
 */
function searchable(text: string, keepClasses = false): string {
  return text
    .replace(URL, " ")
    .replace(FQCN, (m) => (keepClasses ? m : (m.split(".").pop() ?? " ")))
    .replace(/['"`()[\]{}<>]/g, " ")
    .replace(/\b\d[\d.:,-]*\b/g, " ")
    .replace(/[^\p{L}\p{N}_\s.]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
}

export function logEvidenceOf(question: string): LogEvidence | null {
  const lines = extractLogLines(question).filter((l) => l.level !== "INFO");
  const quoted = extractQuotedMessages(question).map((message) => ({ level: "MSG", message }));
  const seen = new Set<string>();
  const messages = [...lines, ...quoted]
    .map((m) => ({ ...m, norm: normalizeLogMessage(m.message) }))
    .filter((m) => m.norm.length >= 20 && !seen.has(m.norm) && seen.add(m.norm));
  if (messages.length === 0) return null;
  const causes = [...new Set(messages.map((m) => causeOf(m.message)).filter((c) => c.length >= 12))];
  const issues = KNOWN_ISSUES.filter((k) => messages.some((m) => issueMatches(k, m.message)) || issueMatches(k, question)).slice(0, 3);
  const queries = [
    ...causes.map((c) => searchable(c, true)),
    ...issues.map((k) => k.kbQuery ?? "").filter(Boolean),
    ...messages.map((m) => searchable(m.message.split(/\s*:\s*/)[0] ?? "")),
  ].filter((q, i, all) => q.split(" ").length >= 2 && all.indexOf(q) === i);
  return { messages, causes, issues, queries: queries.slice(0, 4) };
}

/**
 * Regras do Fluig Hubble que a análise do log já detectou, lidas do contexto do assistente do log
 * (seção "Problemas conhecidos detectados no log", montada pelo próprio Fluig Hubble). O contexto vem do
 * navegador, mas aqui ele só escolhe entre as regras conhecidas: nada do texto é executado.
 */
export function detectedIssuesIn(context: string, max = 3): KnownIssue[] {
  const start = context.indexOf("### Problemas conhecidos detectados no log");
  if (start < 0) return [];
  const end = context.indexOf("\n#", start + 10);
  const block = context.slice(start, end < 0 ? undefined : end);
  return KNOWN_ISSUES.filter((k) => block.includes(`] ${k.title} (`)).slice(0, max);
}

/** Junta as regras detectadas pela análise à evidência da pergunta (sem repetir). */
export function withDetectedIssues(evidence: LogEvidence | null, detected: KnownIssue[]): LogEvidence | null {
  if (detected.length === 0) return evidence;
  const base = evidence ?? { messages: [], causes: [], issues: [], queries: [] };
  const issues = [...base.issues, ...detected.filter((d) => !base.issues.some((k) => k.id === d.id))].slice(0, 4);
  const queries = [...base.queries, ...detected.map((k) => k.kbQuery ?? "").filter((q) => q && !base.queries.includes(q))].slice(0, 5);
  return { ...base, issues, queries };
}

/** Texto da regra do Fluig Hubble como documento do contexto (explicação, passos e o artigo oficial). */
export function ruleDocument(issue: KnownIssue): { title: string; url: string; content: string } {
  const lines = [
    `Problema conhecido reconhecido pelas regras do Fluig Hubble: ${issue.title}.`,
    issue.hint,
    issue.checks?.length ? `Como investigar:\n${issue.checks.map((c, i) => `${i + 1}. ${c}`).join("\n")}` : "",
    issue.reference ? `Procedimento oficial: ${issue.referenceTitle ? `${issue.referenceTitle} — ` : ""}${issue.reference}` : "",
  ];
  return { title: `Regra do Fluig Hubble: ${issue.title}`, url: issue.reference ?? "https://www.fluighubble.com.br/ajuda#analise", content: lines.filter(Boolean).join("\n\n") };
}
