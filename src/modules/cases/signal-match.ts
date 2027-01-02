/**
 * Casamento do log com os sinais (linhas de log) dos casos resolvidos, com ESPECIFICIDADE. Código puro.
 *
 * - Índice: cada assinatura distinta e em quantos casos aparece (`cases`). Assinatura presente em
 *   muitos casos diferentes (aviso do Hibernate, lentidão de dataset...) é genérica: estava colada no
 *   ticket, mas não era a causa. Sozinha, não liga um caso ao log.
 * - Matcher: compara milhares de mensagens do log com milhares de assinaturas sem varrer tudo contra
 *   tudo (palavras-âncora), com a MESMA regra do índice de citações (citationMatches).
 * - Ranking: o caso precisa de ao menos uma assinatura específica; casos repetidos (mesmo título e
 *   mesma solução) contam uma vez.
 */
import { citationMatches, substantiveLetters } from "@/modules/support/log-citations";
import type { CaseHit, CaseSummary } from "./case-search";

/** A partir de quantos casos diferentes uma assinatura é genérica. */
export const GENERIC_SIGNAL_CASES = 5;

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
 * Assinaturas específicas (em menos de GENERIC_SIGNAL_CASES casos distintos) a partir das linhas de
 * support_case_signals. Mesmo resultado de buildSignalIndex sobre os casos, filtrado pelo teto.
 */
export function specificSignalNorms(rows: readonly { case_id: string; norm: string }[]): string[] {
  const casesByNorm = new Map<string, Set<string>>();
  for (const s of rows) {
    const set = casesByNorm.get(s.norm);
    if (set) set.add(s.case_id);
    else casesByNorm.set(s.norm, new Set([s.case_id]));
  }
  return [...casesByNorm].filter(([, ids]) => ids.size < GENERIC_SIGNAL_CASES).map(([norm]) => norm);
}

const freqCache = new WeakMap<readonly CaseSummary[], Map<string, number>>();
/** Em quantos casos cada assinatura aparece (em cache por lista de casos). */
export function signalFrequency(cases: readonly CaseSummary[]): Map<string, number> {
  let m = freqCache.get(cases);
  if (!m) {
    m = new Map(buildSignalIndex(cases).map((e) => [e.norm, e.cases]));
    freqCache.set(cases, m);
  }
  return m;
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

export type SignalMatch = { norm: string; equal: boolean };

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
      for (const n of candidates) if (citationMatches(message, n, loose)) out.push({ norm: n, equal: n === message });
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
 * título, no problema ou na causa (com as evidências). Linha colada de passagem no ticket (um aviso comum que não
 * era o problema) não passa.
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

/**
 * Casos ligados ao log pelas assinaturas que casaram (`matched`: assinatura -> igual?). Uma assinatura
 * só liga o caso se for ESPECÍFICA: em menos de GENERIC_SIGNAL_CASES casos, com texto descritivo
 * (MIN_SIGNAL_LETTERS, não só o nome da exceção) e central no caso (isCentralSignal). Pontuação: a
 * melhor (igual vale mais que contida; longa vale mais que curta) + um pouco por assinatura a mais + a
 * confiança do caso. Casos repetidos (título quase igual ou mesmo título e solução) contam uma vez.
 */
export function rankCasesByMatchedSignals(cases: readonly CaseSummary[], matched: ReadonlyMap<string, boolean>, max: number): CaseHit[] {
  if (matched.size === 0) return [];
  const freq = signalFrequency(cases);
  const hits: CaseHit[] = [];
  for (const c of cases) {
    let best = 0;
    let bestNorm: string | null = null;
    let extra = 0;
    for (const s of c.signals) {
      const equal = matched.get(s.norm);
      if (equal === undefined || (freq.get(s.norm) ?? 0) >= GENERIC_SIGNAL_CASES) continue;
      if (substantiveLetters(s.norm) < MIN_SIGNAL_LETTERS || !isCentralSignal(s.norm, c)) continue;
      const score = (equal ? 2 : 1) + Math.min(1, s.norm.length / 200);
      if (score > best) {
        if (bestNorm) extra++;
        best = score;
        bestNorm = s.norm;
      } else extra++;
    }
    if (bestNorm) hits.push({ case: c, via: "log", score: best + 0.25 * Math.min(extra, 4) + c.confidence, signal: bestNorm });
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
