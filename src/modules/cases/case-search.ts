/**
 * Busca nos casos resolvidos (tickets do Zendesk/Jira já extraídos, anonimizados e filtrados por
 * relevância), para o Assistente, o chat do log e a análise do log. Código puro (testado).
 *
 * Dois caminhos:
 *  - erro com linha de log: a MESMA assinatura normalizada do índice de citações da documentação
 *    (normalizeLogMessage / citationMatches), então o erro do server.log encontra o ticket com o
 *    mesmo erro colado;
 *  - dúvida (sem log): palavras da pergunta no título, no problema e na resposta/solução do caso.
 *
 * Casos não são documentação oficial: quem usa deve marcá-los como "(Orientação do time de suporte Fluig.)".
 */
import { normalizeLogMessage } from "@/modules/support/log-citations";
import { buildSignalIndex, createSignalMatcher, mergeSignalMatch, rankCasesByMatchedSignals, type MatchedSignal } from "./signal-match";
import type { CaseKind, Grounded } from "./types";

export type CaseSummary = {
  id: string;
  kind: CaseKind;
  title: string;
  problem: Grounded | null;
  cause: Grounded | null;
  resolution: Grounded | null;
  answer: Grounded | null;
  fluigVersion: string | null;
  solvedAt: string | null;
  group: string | null;
  confidence: number;
  signals: { level: string; norm: string }[];
};

/** `signal`: a assinatura do caso que ligou ao log (só em via "log"). */
export type CaseHit = { case: CaseSummary; via: "log" | "texto"; score: number; signal?: string };

/** Marca obrigatória de conteúdo que não vem da documentação oficial (princípio 1). */
export const SUPPORT_TEAM_MARK = "(Orientação do time de suporte Fluig.)";

const matcherCache = new WeakMap<readonly CaseSummary[], ReturnType<typeof createSignalMatcher>>();

/**
 * Casos cujos sinais de log correspondem às mensagens (já normalizadas) do log ou da pergunta.
 * Assinatura genérica (presente em muitos casos) não liga um caso sozinha; ver signal-match.ts.
 */
export function matchCasesBySignals(messages: { norm: string; level: string }[], cases: CaseSummary[], max = 3): CaseHit[] {
  if (messages.length === 0) return [];
  let matcher = matcherCache.get(cases);
  if (!matcher) {
    matcher = createSignalMatcher(buildSignalIndex(cases));
    matcherCache.set(cases, matcher);
  }
  const matched = new Map<string, MatchedSignal>();
  for (const m of messages) for (const hit of matcher.match(m.norm, m.level !== "INFO")) mergeSignalMatch(matched, hit);
  return rankCasesByMatchedSignals(cases, matched, max);
}

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const STOP = new Set([
  "para", "como", "qual", "quais", "que", "com", "por", "uma", "umas", "uns", "dos", "das", "nos", "nas", "este", "esta", "esse", "essa", "isso",
  "quando", "onde", "porque", "pode", "podem", "sobre", "mais", "menos", "muito", "fluig", "plataforma", "erro", "problema", "ticket", "cliente",
  "usuario", "usuarios", "preciso", "gostaria", "saber", "consigo", "conseguir", "fazer", "feito", "ainda", "apos", "antes", "depois", "estou",
  "esta", "estao", "temos", "tenho", "seria", "sendo", "mesmo", "outro", "outra", "todos", "todas", "cada", "entre", "favor", "ola", "bom", "dia",
]);
const tokens = (s: string) => [...new Set(fold(s).split(/[^a-z0-9_.]+/).filter((w) => w.length >= 4 && !STOP.has(w) && !/^\d+$/.test(w)))];

/**
 * Casos parecidos com a pergunta por palavras (dúvidas e erros descritos sem log). Exige ao menos
 * 2 palavras em comum e pelo menos metade das palavras da pergunta (até 6) para não trazer ruído.
 */
export function searchCasesByText(query: string, cases: CaseSummary[], max = 3): CaseHit[] {
  const q = tokens(query).slice(0, 12);
  if (q.length < 2) return [];
  const need = Math.max(2, Math.min(6, Math.ceil(q.length / 2)));
  const hits: CaseHit[] = [];
  for (const c of cases) {
    const title = new Set(tokens(c.title));
    const body = new Set(tokens([c.problem?.value, c.cause?.value, c.resolution?.value, c.answer?.value].filter(Boolean).join(" ")));
    let matched = 0;
    let score = 0;
    for (const w of q) {
      if (title.has(w)) {
        matched++;
        score += 2;
      } else if (body.has(w)) {
        matched++;
        score += 1;
      }
    }
    if (matched >= need) hits.push({ case: c, via: "texto", score: score / q.length + c.confidence });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, max);
}

/** Mensagens de log (normalizadas) para casar com os sinais dos casos. */
export function normalizedMessages(lines: { level: string; message: string }[]): { norm: string; level: string }[] {
  const seen = new Set<string>();
  return lines
    .map((l) => ({ level: l.level, norm: normalizeLogMessage(l.message) }))
    .filter((m) => m.norm.length >= 20 && !seen.has(m.norm) && seen.add(m.norm));
}

/** Texto do caso como documento do contexto da IA (sem nada que identifique o cliente). */
export function caseDocument(c: CaseSummary): string {
  const lines = [
    `Caso resolvido pelo suporte do Fluig ${SUPPORT_TEAM_MARK} Não é documentação oficial: use como experiência do time, e prefira a documentação oficial quando as duas divergirem.`,
    `Tipo: ${c.kind === "duvida" ? "dúvida" : c.kind}${c.fluigVersion ? ` · versão do Fluig: ${c.fluigVersion}` : ""}${c.solvedAt ? ` · resolvido em ${c.solvedAt.slice(0, 7)}` : ""}`,
    c.problem ? `Problema: ${c.problem.value}` : null,
    c.cause ? `Causa confirmada: ${c.cause.value}` : null,
    c.resolution ? `O que resolveu: ${c.resolution.value}` : null,
    c.answer ? `Resposta dada: ${c.answer.value}` : null,
    c.signals.length ? `Mensagens de log do ticket: ${c.signals.slice(0, 3).map((s) => s.norm.slice(0, 160)).join(" | ")}` : null,
  ];
  return lines.filter(Boolean).join("\n");
}
