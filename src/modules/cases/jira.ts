/**
 * Issues do Jira (projetos do Fluig) no pipeline de casos. Código puro.
 *  - jiraKind: o campo Tipo vira a categoria (Apoio, Manutenção, Melhoria, outro).
 *  - templateSections: a descrição segue um modelo (Ambiente, Passos, Esperado, Obtido...); as seções
 *    vão rotuladas para a IA, o que reduz texto solto e erro de extração.
 *  - zendeskIdsOf: o número do ticket do Zendesk que originou a issue (liga as duas bases).
 *  - analysisWeight: comentários de análise ("Reprodução", "Resultado", "Causa", "Solução") primeiro.
 *  - mergeTicketWithIssues: ticket e issues ligadas viram um caso só (relato + análise do produto).
 */
import type { JiraKind, SourceTicket, TicketComment } from "./types";

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export function jiraKind(issueType: string | null | undefined): JiraKind {
  const t = fold(issueType ?? "");
  if (/^apoio|suporte|duvida|consulta/.test(t)) return "apoio";
  if (/manutenc|bug|defeito|erro|correc|incidente/.test(t)) return "manutencao";
  if (/melhoria|improvement|nova funcionalidade|feature|evolu/.test(t)) return "melhoria";
  return "outro";
}

/** Títulos de seção usados nos modelos de descrição e nos comentários de análise. */
const SECTION_NAMES = [
  "ambiente",
  "versao",
  "passos",
  "passos para reproduzir",
  "reproducao",
  "esperado",
  "resultado esperado",
  "obtido",
  "resultado obtido",
  "resultado",
  "analise",
  "causa",
  "causa raiz",
  "solucao",
  "solucao aplicada",
  "contorno",
  "evidencias",
  "observacoes",
];
const SECTION_LINE = new RegExp(`^\\s*(?:[#*_>-]\\s*)*(${[...SECTION_NAMES].sort((a, b) => b.length - a.length).map((n) => n.replace(/ /g, "\\s+")).join("|")})\\s*[:：]?\\s*(?:[*_]\\s*)*(.*)$`, "i");

/** Seções da descrição em modelo (nome normalizado → texto). Texto fora de seção fica em "texto". */
export function templateSections(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  let current = "texto";
  for (const line of text.split(/\r?\n/)) {
    const m = SECTION_LINE.exec(fold(line));
    if (m && line.trim().length <= 120) {
      current = m[1].replace(/\s+/g, " ");
      // Conteúdo na mesma linha do título ("Ambiente: Fluig 1.8.2"): pega do texto original.
      const rest = line.replace(/^[^:：]*[:：]\s*/, "");
      if (rest !== line && rest.trim()) out[current] = `${out[current] ? `${out[current]}\n` : ""}${rest.trim()}`;
      continue;
    }
    if (!line.trim()) continue;
    out[current] = `${out[current] ? `${out[current]}\n` : ""}${line.trim()}`;
  }
  return out;
}

/** Comentário com cara de análise do time (pesa mais na causa). */
export function analysisWeight(body: string): number {
  const t = fold(body);
  let w = 0;
  if (/\b(?:causa|causa raiz|identificamos|identificado|o problema (?:era|ocorre|acontece))\b/.test(t)) w += 2;
  if (/\b(?:solucao|corrigid|correcao|ajustad|aplicad|resolvid|contorno)\b/.test(t)) w += 2;
  if (/\b(?:reproducao|reproduzid|simulad|resultado)\b/.test(t)) w += 1;
  if (/\b(?:pode ser|talvez|verifique se|seria interessante|aguardando)\b/.test(t)) w -= 1;
  return w;
}

/** Números de ticket do Zendesk citados (campo do chamado, links ou "ticket 123456"). */
export function zendeskIdsOf(...texts: (string | null | undefined)[]): string[] {
  const ids = new Set<string>();
  for (const t of texts) {
    if (!t) continue;
    for (const m of t.matchAll(/(?:zendesk\.com\/agent\/tickets\/|tickets?\s*(?:n[ºo°.]?\s*)?#?\s*|chamado\s*(?:n[ºo°.]?\s*)?#?\s*)(\d{5,9})\b/gi)) ids.add(m[1]);
    if (/^\s*\d{5,9}\s*$/.test(t)) ids.add(t.trim());
  }
  return [...ids];
}

/** Texto da descrição com as seções rotuladas, para entrar como primeiro "comentário" da issue. */
export function labeledDescription(description: string): string {
  const sections = templateSections(description);
  const order = ["texto", ...SECTION_NAMES];
  return order
    .filter((k) => sections[k])
    .map((k) => (k === "texto" ? sections[k] : `${k.toUpperCase()}: ${sections[k]}`))
    .join("\n\n");
}

/**
 * Comentários da issue na ordem do tempo, mas com os de análise movidos para o fim (o renderTicket
 * corta o meio quando o texto é longo e preserva o começo e o fim).
 */
export function orderJiraComments(comments: TicketComment[]): TicketComment[] {
  const scored = comments.map((c, i) => ({ c, i, w: analysisWeight(c.body) }));
  return [...scored.filter((s) => s.w <= 0), ...scored.filter((s) => s.w > 0)].map((s) => s.c);
}

/**
 * Junta o ticket com as issues ligadas (pelo número do ticket ou pela chave citada): os comentários
 * da issue entram depois dos do ticket, identificados, e as versões e o tipo vêm do Jira.
 */
export function mergeTicketWithIssues(ticket: SourceTicket, issues: SourceTicket[]): SourceTicket {
  const linked = issues.filter((i) => i.system === "jira" && (ticket.jiraKeys.includes(i.id) || i.jira?.zendeskIds.includes(ticket.id)));
  if (linked.length === 0) return ticket;
  const extra = linked.flatMap((i) => i.comments.map((c) => ({ ...c, id: `${i.id}:${c.id}`, body: `[${i.id} · ${i.jira?.issueType ?? "Jira"}] ${c.body}` })));
  const main = linked[0].jira;
  return {
    ...ticket,
    jiraKeys: [...new Set([...ticket.jiraKeys, ...linked.map((i) => i.id)])],
    fluigVersion: ticket.fluigVersion ?? linked.find((i) => i.fluigVersion)?.fluigVersion ?? null,
    knownNames: [...new Set([...ticket.knownNames, ...linked.flatMap((i) => i.knownNames)])],
    comments: [...ticket.comments, ...extra],
    jira: main ? { ...main, zendeskIds: [...new Set([ticket.id, ...main.zendeskIds])] } : undefined,
  };
}
