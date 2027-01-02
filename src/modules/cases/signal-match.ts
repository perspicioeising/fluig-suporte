/**
 * Casamento do log com os sinais (linhas de log) dos casos resolvidos, com ESPECIFICIDADE. Código puro.
 *
 * - Índice: cada assinatura distinta e em quantos casos aparece (`cases`). Assinatura presente em
 *   muitos casos diferentes (aviso do Hibernate, lentidão de dataset...) é genérica: estava colada no
 *   ticket, mas não era a causa. Sozinha, não liga um caso ao log.
 * - Matcher: compara milhares de mensagens do log com milhares de assinaturas sem varrer tudo contra
 *   tudo (palavras-âncora), com a MESMA regra do índice de citações (citationMatches). Devolve também o
 *   TRECHO EM COMUM (posição dentro da assinatura): quando a mensagem do log está contida numa linha
 *   maior do ticket, o que liga os dois é só esse trecho.
 * - Ranking: o trecho em comum precisa ser específico (raro entre os casos, descritivo e central no
 *   caso); casos repetidos contam uma vez.
 */
import { citationMatches, substantiveLetters } from "@/modules/support/log-citations";
import type { CaseHit, CaseSummary } from "./case-search";

/**
 * Tira restos de HTML das assinaturas gravadas (o texto do ticket às vezes traz "&nbsp;", "&gt;"):
 * o server.log não tem entidades, e sem isso a mesma mensagem não casa. Idempotente.
 */
export function cleanStoredNorm(norm: string): string {
  return norm
    .replace(/&nbsp;?/g, " ")
    .replace(/&gt;?/g, ">")
    .replace(/&lt;?/g, "<")
    .replace(/&amp;?/g, "&")
    .replace(/&#\d+;?/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[\s.:;,…]+$/, "");
}

export type SignalIndexEntry = { norm: string; level: string; cases: number };

/** Assinaturas distintas dos casos, com a quantidade de casos em que cada uma aparece. */
export function buildSignalIndex(cases: readonly CaseSummary[]): SignalIndexEntry[] {
  const map = new Map<string, { level: string; ids: Set<string> }>();
  for (const c of cases)
    for (const s of c.signals) {
      const cur = map.get(s.norm);
      if (cur) cur.ids.add(c.id);
      else map.set(s.norm, { level: s.level, ids: new Set([c.id]) });
    }
  return [...map].map(([norm, v]) => ({ norm, level: v.level, cases: v.ids.size }));
}

/**
 * Assinaturas distintas a partir das linhas de support_case_signals (já limpas com cleanStoredNorm),
 * para o navegador casar com o log. Todas entram: quem decide se o trecho em comum é ruído ou problema
 * recorrente é o ranking (isNoiseTrecho), com o texto dos casos. Mesmo conjunto de buildSignalIndex.
 */
export function distinctSignalNorms(rows: readonly { norm: string }[]): string[] {
  return [...new Set(rows.map((r) => r.norm))];
}

/**
 * Um trecho do log que ligaria este tanto de casos diferentes não distingue nenhum: é sintoma genérico
 * (a mensagem que a tela mostra para qualquer erro, por exemplo).
 */
export const MAX_CASES_PER_TRECHO = 5;

/** A partir de quantos tickets com o trecho vale olhar se eles tratam dele (ruído x problema recorrente). */
export const MIN_TICKETS_FOR_SHARE = 3;
/** Fração mínima desses tickets que precisa tratar do trecho para ele não ser ruído. */
export const MIN_TREATING_SHARE = 0.6;

export type TrechoStats = { containing: number; treating: number };
const overlapCache = new WeakMap<readonly CaseSummary[], Map<string, TrechoStats>>();
/**
 * Em quantos casos o trecho aparece (igual ou DENTRO de alguma assinatura) e quantos deles TRATAM dele
 * (isCentralSignal). Pega as variações de uma mensagem ("ut010019: response already commited" dentro
 * de linhas com caminhos diferentes), que a contagem exata não pega. Em cache por lista de casos.
 */
export function casesContaining(cases: readonly CaseSummary[], overlap: string): TrechoStats {
  let m = overlapCache.get(cases);
  if (!m) {
    m = new Map();
    overlapCache.set(cases, m);
  }
  const cached = m.get(overlap);
  if (cached) return cached;
  const stats: TrechoStats = { containing: 0, treating: 0 };
  for (const c of cases) {
    if (!c.signals.some((s) => s.norm.includes(overlap))) continue;
    stats.containing++;
    if (isCentralSignal(overlap, c)) stats.treating++;
  }
  m.set(overlap, stats);
  return stats;
}

/**
 * Trecho que é RUÍDO: está em vários tickets, mas a maioria não trata dele (estava colado de passagem,
 * ex.: "response already commited" em 10 tickets, 2 sobre ele). Já "arquivo principal não encontrado",
 * em 25 tickets com 23 sobre ele, é um problema recorrente e continua ligando.
 */
export function isNoiseTrecho(stats: TrechoStats): boolean {
  return stats.containing >= MIN_TICKETS_FOR_SHARE && stats.treating / stats.containing < MIN_TREATING_SHARE;
}

/** Palavras (>= 5 letras) cercadas por não-letras DENTRO do texto: continuam palavras inteiras em qualquer texto que o contenha. */
function interiorWords(norm: string): string[] {
  const text = norm.replace(/<(?:n|str|hex|uuid|url)>/g, " ");
  const out: string[] = [];
  for (const m of text.matchAll(/[a-z]{5,}/g)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    if (start > 0 && end < text.length) out.push(m[0]);
  }
  return out;
}
const longest = (words: string[]) => (words.length ? words.reduce((a, b) => (b.length > a.length ? b : a)) : null);

/**
 * Assinatura que casou e o trecho em comum com o log (`start`/`length` dentro da assinatura): a
 * assinatura inteira quando ela está contida na mensagem (ou é igual); a mensagem quando é ela que
 * está contida na assinatura.
 */
export type SignalMatch = { norm: string; equal: boolean; start: number; length: number };
export type MatchedSignal = { equal: boolean; start: number; length: number };

/** Junta casamentos da mesma assinatura: exato se algum foi; fica o maior trecho em comum. */
export function mergeSignalMatch(map: Map<string, MatchedSignal>, m: SignalMatch): void {
  const cur = map.get(m.norm);
  if (!cur) {
    map.set(m.norm, { equal: m.equal, start: m.start, length: m.length });
    return;
  }
  cur.equal ||= m.equal;
  if (m.length > cur.length) {
    cur.start = m.start;
    cur.length = m.length;
  }
}

/**
 * Matcher sobre as assinaturas. `match(mensagemNormalizada, loose)`:
 *  - assinatura igual ou contida na mensagem: a palavra-âncora da assinatura está na mensagem;
 *  - (loose) mensagem contida na assinatura: a palavra-âncora da mensagem está na assinatura.
 * Assinatura sem palavra-âncora é comparada sempre (são poucas).
 */
export function createSignalMatcher(entries: readonly { norm: string }[]) {
  const byAnchor = new Map<string, string[]>();
  const byWord = new Map<string, string[]>();
  const always: string[] = [];
  const push = (m: Map<string, string[]>, k: string, v: string) => {
    const list = m.get(k);
    if (list) list.push(v);
    else m.set(k, [v]);
  };
  for (const { norm } of entries) {
    const words = interiorWords(norm);
    const anchor = longest(words);
    if (anchor) push(byAnchor, anchor, norm);
    else always.push(norm);
    for (const w of new Set(words)) push(byWord, w, norm);
  }
  return {
    match(message: string, loose: boolean): SignalMatch[] {
      const candidates = new Set<string>(always);
      const words = interiorWords(message);
      for (const w of new Set(words)) for (const n of byAnchor.get(w) ?? []) candidates.add(n);
      if (loose) {
        const anchor = longest(words);
        if (anchor) for (const n of byWord.get(anchor) ?? []) candidates.add(n);
      }
      const out: SignalMatch[] = [];
      for (const n of candidates) {
        if (!citationMatches(message, n, loose)) continue;
        // Assinatura dentro da mensagem (ou igual): o trecho é a assinatura inteira. Senão, a mensagem.
        const inner = message.includes(n);
        out.push({ norm: n, equal: n === message, start: inner ? 0 : n.indexOf(message), length: inner ? n.length : message.length });
      }
      return out;
    },
  };
}

const fold = (s: string | null | undefined) =>
  (s ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Letras descritivas mínimas (fora de nomes de exceção e marcadores) para a linha ligar um caso. */
export const MIN_SIGNAL_LETTERS = 20;
/** Fração mínima das palavras da linha que o caso precisa mencionar (título, problema ou causa). */
export const MIN_CENTRAL_SHARE = 0.5;
/** ...ou este tanto de palavras distintivas em comum (linhas longas, com muito texto do erro). */
export const MIN_CENTRAL_WORDS = 3;

// Palavras que não distinguem um erro de outro.
const COMMON = new Set(
  "java lang javax exception error erro erros failed falha null with from this that have para como pelo pela esta este nesse nessa caso quando http https portal home".split(" "),
);
/** Palavras distintivas de uma linha de log (sem acento, >= 4 letras, sem códigos como ut005023). */
export function signalWords(norm: string): string[] {
  const words = fold(norm.replace(/<(?:n|str|hex|uuid|url)>/g, " ")).split(" ");
  return [...new Set(words.filter((w) => w.length >= 4 && !COMMON.has(w) && !/^\d+$/.test(w) && !/^[a-z]{2,6}\d{3,}$/.test(w)))];
}

/**
 * O caso TRATA desta linha? Metade das palavras distintivas da linha (ou pelo menos 3) aparece no
 * título, no problema ou na causa (com as evidências). Linha colada de passagem no ticket (um aviso
 * comum que não era o problema) não passa.
 */
export function isCentralSignal(norm: string, c: CaseSummary): boolean {
  const words = signalWords(norm);
  if (words.length === 0) return false;
  const text = ` ${fold([c.title, c.problem?.value, c.problem?.evidence, c.cause?.value, c.cause?.evidence].filter(Boolean).join(" "))} `;
  const shared = words.filter((w) => text.includes(w)).length;
  return shared >= MIN_CENTRAL_WORDS || shared / words.length >= MIN_CENTRAL_SHARE;
}

const titleWords = (t: string) => new Set(fold(t).split(" ").filter((w) => w.length >= 3));
/** Títulos quase iguais (o ticket e a cópia migrada, ou o mesmo problema aberto duas vezes). */
function similarTitles(a: Set<string>, b: Set<string>): boolean {
  let inter = 0;
  for (const w of a) if (b.has(w)) inter++;
  const union = a.size + b.size - inter;
  return union > 0 && inter / union >= 0.6;
}

/** Trecho em comum dentro da assinatura; posição inválida vale a assinatura inteira. */
function overlapOf(norm: string, m: MatchedSignal): string {
  const ok = Number.isInteger(m.start) && Number.isInteger(m.length) && m.start >= 0 && m.length > 0 && m.start + m.length <= norm.length;
  return ok ? norm.slice(m.start, m.start + m.length) : norm;
}

/**
 * Casos ligados ao log pelas assinaturas que casaram (`matched`: assinatura -> trecho em comum).
 * O que liga o caso é o TRECHO EM COMUM com o log, e ele precisa ser ESPECÍFICO:
 *  - descritivo: MIN_SIGNAL_LETTERS letras fora do nome da exceção;
 *  - central no caso (isCentralSignal): o caso trata dele;
 *  - não ser ruído (isNoiseTrecho): entre os tickets que contêm o trecho, a maioria trata dele;
 *  - distinguir: não ligar MAX_CASES_PER_TRECHO casos ou mais (sintoma genérico).
 * Pontuação: o melhor trecho (exato vale mais que contido; longo vale mais que curto) + um pouco por
 * trecho a mais + a confiança do caso. Casos repetidos (título quase igual ou mesmo título e solução)
 * contam uma vez. `signal` é a assinatura do caso que ligou (para exibir).
 */
export function rankCasesByMatchedSignals(cases: readonly CaseSummary[], matched: ReadonlyMap<string, MatchedSignal>, max: number): CaseHit[] {
  if (matched.size === 0) return [];
  // 1ª passada: trechos que passam nos testes, por caso, e quantos casos cada trecho ligaria.
  type Candidate = { norm: string; overlap: string; score: number };
  const perCase = new Map<CaseSummary, Candidate[]>();
  const casesByTrecho = new Map<string, Set<string>>();
  for (const c of cases) {
    for (const s of c.signals) {
      const m = matched.get(s.norm);
      if (!m) continue;
      const overlap = overlapOf(s.norm, m);
      // Dos testes mais baratos para o mais caro (a contagem varre os casos).
      if (substantiveLetters(overlap) < MIN_SIGNAL_LETTERS || !isCentralSignal(overlap, c)) continue;
      if (isNoiseTrecho(casesContaining(cases, overlap))) continue;
      const list = perCase.get(c) ?? [];
      list.push({ norm: s.norm, overlap, score: (m.equal ? 2 : 1) + Math.min(1, overlap.length / 200) });
      perCase.set(c, list);
      const ids = casesByTrecho.get(overlap) ?? new Set<string>();
      ids.add(c.id);
      casesByTrecho.set(overlap, ids);
    }
  }
  // 2ª passada: trecho que ligaria MAX_CASES_PER_TRECHO casos ou mais é sintoma genérico (ex.: "Ops,
  // algo deu errado!", que a tela mostra para qualquer erro) e não aponta nenhum deles.
  const hits: CaseHit[] = [];
  for (const [c, list] of perCase) {
    const valid = list.filter((x) => (casesByTrecho.get(x.overlap)?.size ?? 0) < MAX_CASES_PER_TRECHO).sort((a, b) => b.score - a.score);
    if (valid.length === 0) continue;
    hits.push({ case: c, via: "log", score: valid[0].score + 0.25 * Math.min(valid.length - 1, 4) + c.confidence, signal: valid[0].norm });
  }
  hits.sort((a, b) => b.score - a.score);
  const seen = new Set<string>();
  const titles: Set<string>[] = [];
  const out: CaseHit[] = [];
  for (const h of hits) {
    const key = `${fold(h.case.title)}|${fold(h.case.resolution?.value ?? h.case.answer?.value).slice(0, 120)}`;
    const words = titleWords(h.case.title);
    if (seen.has(key) || titles.some((t) => similarTitles(t, words))) continue;
    seen.add(key);
    titles.push(words);
    out.push(h);
    if (out.length >= max) break;
  }
  return out;
}
