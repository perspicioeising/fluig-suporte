import { detach } from "./detach";
import { signatureOf } from "./log-analysis";
import type { LogEvent } from "./log-parser";

/** Cópia do evento com textos independentes do bloco lido (ver detach.ts). */
function keep(e: LogEvent): LogEvent {
  return {
    ...e,
    timestamp: detach(e.timestamp),
    category: detach(e.category),
    thread: detach(e.thread),
    message: detach(e.message),
    detail: detach(e.detail),
  };
}

/**
 * Seleciona quais eventos de erro/aviso guardar com o detalhe completo (stack trace), sem guardar
 * o arquivo inteiro. Em vez de "os primeiros N", guarda por padrão (assinatura) as primeiras e as
 * últimas ocorrências: todo padrão do arquivo fica representado, mesmo os raros que aparecem só no
 * fim. Há um teto geral; acima dele, só padrões novos entram (com 1 ocorrência).
 */
export const FIRST_PER_PATTERN = 15;
/** Avisos são mais numerosos e menos críticos: guardam menos exemplos do início. */
export const FIRST_PER_PATTERN_WARN = 6;
export const LAST_PER_PATTERN = 5;
export const MAX_RETAINED_TOTAL = 15_000;
/** Teto absoluto (evita crescer sem limite com milhares de padrões distintos). */
export const HARD_CAP_TOTAL = 30_000;

/**
 * Regra de retenção, independente do que é guardado (o evento inteiro na leitura contínua, só a
 * linha na escolha da análise em paralelo). `make` só roda para o que de fato fica guardado.
 */
function createRetentionCore<T>() {
  const entries = new Map<string, { first: T[]; last: T[] }>();
  let retained = 0;
  let sampled = false;
  return {
    feed<R>(raw: R, sig: string, warn: boolean, make: (raw: R) => T) {
      let entry = entries.get(sig);
      if (!entry) {
        entry = { first: [], last: [] };
        entries.set(detach(sig), entry);
      }
      const firstLimit = warn ? FIRST_PER_PATTERN_WARN : FIRST_PER_PATTERN;
      const overCap = retained >= MAX_RETAINED_TOTAL;

      // Sempre guarda ao menos uma ocorrência por padrão (até o teto absoluto).
      if (entry.first.length === 0 && retained < HARD_CAP_TOTAL) {
        entry.first.push(make(raw));
        retained++;
        return;
      }
      if (!overCap && entry.first.length < firstLimit) {
        entry.first.push(make(raw));
        retained++;
        return;
      }
      // Além das primeiras: mantém só as últimas (a mais antiga sai quando entra uma nova).
      sampled = true;
      if (entry.last.length < LAST_PER_PATTERN) {
        if (!overCap) {
          entry.last.push(make(raw));
          retained++;
        } else if (entry.last.length > 0) {
          entry.last.shift();
          entry.last.push(make(raw));
        }
        return;
      }
      entry.last.shift();
      entry.last.push(make(raw));
    },
    items(): T[] {
      const all: T[] = [];
      for (const e of entries.values()) all.push(...e.first, ...e.last);
      return all;
    },
    retained: () => retained,
    sampled: () => sampled,
  };
}

export type Retainer = {
  feed: (event: LogEvent) => void;
  /** Eventos guardados, em ordem de linha. */
  events: () => LogEvent[];
  /** True se algum padrão teve mais ocorrências do que as guardadas. */
  sampled: () => boolean;
};

export function createRetainer(): Retainer {
  const core = createRetentionCore<LogEvent>();
  return {
    feed(event) {
      core.feed(event, signatureOf(event), event.level === "WARN", keep);
    },
    events: () => core.items().sort((a, b) => a.line - b.line),
    sampled: core.sampled,
  };
}

/* ------------------------ escolha da amostra na análise em paralelo ------------------------ */

type Candidate = { line: number; warn: boolean };

/** Candidatos de um trecho do log, por padrão (só números: o texto é lido do arquivo no fim). */
export type RetentionPartial = { sig: string; seen: number; head: Candidate[]; nonWarn: Candidate[]; tail: Candidate[] }[];

/**
 * Quantos candidatos cada trecho guarda por padrão. Cobrem tudo o que a regra pode escolher:
 * - entram no início só ocorrências entre as 6 primeiras do padrão (avisos) ou entre as 15 primeiras
 *   que não são aviso: `head` (15 primeiras) e `nonWarn` (15 primeiras que não são aviso);
 * - as 5 últimas guardadas ficam entre as 20 últimas de algum trecho (5 + até 15 que entraram no início).
 */
const TAIL_CANDIDATES = LAST_PER_PATTERN + FIRST_PER_PATTERN;

export function createRetentionCandidates() {
  const map = new Map<string, { seen: number; head: Candidate[]; nonWarn: Candidate[]; tail: Candidate[] }>();
  return {
    feed(e: LogEvent, sig = signatureOf(e)) {
      let p = map.get(sig);
      if (!p) {
        p = { seen: 0, head: [], nonWarn: [], tail: [] };
        map.set(detach(sig), p);
      }
      p.seen++;
      const c = { line: e.line, warn: e.level === "WARN" };
      if (p.head.length < FIRST_PER_PATTERN) p.head.push(c);
      if (!c.warn && p.nonWarn.length < FIRST_PER_PATTERN) p.nonWarn.push(c);
      p.tail.push(c);
      if (p.tail.length > TAIL_CANDIDATES) p.tail.shift();
    },
    partial(): RetentionPartial {
      return [...map].map(([sig, p]) => ({ sig, ...p }));
    },
  };
}

/**
 * Aplica a regra de retenção aos candidatos de todos os trechos (na ordem do arquivo) e devolve as
 * linhas a guardar. Igual à leitura contínua enquanto o total guardado fica abaixo de
 * MAX_RETAINED_TOTAL (`exact`); acima disso a escolha da amostra pode variar um pouco (as contagens
 * não mudam: vêm do agregador).
 */
export function selectRetained(parts: RetentionPartial[]): { lines: number[]; sampled: boolean; exact: boolean } {
  const seen = new Map<string, number>();
  const pool = new Map<number, { line: number; warn: boolean; sig: string }>();
  for (const part of parts) {
    for (const p of part) {
      seen.set(p.sig, (seen.get(p.sig) ?? 0) + p.seen);
      for (const c of [...p.head, ...p.nonWarn, ...p.tail]) pool.set(c.line, { ...c, sig: p.sig });
    }
  }
  const ordered = [...pool.values()].sort((a, b) => a.line - b.line);
  const core = createRetentionCore<number>();
  const perSig = new Map<string, number>();
  for (const c of ordered) {
    core.feed(c, c.sig, c.warn, (x) => x.line);
    perSig.set(c.sig, (perSig.get(c.sig) ?? 0) + 1);
  }
  // Ocorrências que não viraram candidatas ficaram além das primeiras: a amostra é parcial.
  let gaps = false;
  for (const [sig, n] of seen) if (n > (perSig.get(sig) ?? 0)) gaps = true;
  const lines = core.items().sort((a, b) => a - b);
  return { lines, sampled: core.sampled() || gaps, exact: core.retained() < MAX_RETAINED_TOTAL };
}
