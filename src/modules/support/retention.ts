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

type Entry = { first: LogEvent[]; last: LogEvent[]; seen: number };

export type Retainer = {
  feed: (event: LogEvent) => void;
  /** Eventos guardados, em ordem de linha. */
  events: () => LogEvent[];
  /** True se algum padrão teve mais ocorrências do que as guardadas. */
  sampled: () => boolean;
};

export function createRetainer(): Retainer {
  const entries = new Map<string, Entry>();
  let retained = 0;
  let sampled = false;

  return {
    feed(event) {
      const sig = signatureOf(event);
      let entry = entries.get(sig);
      if (!entry) {
        entry = { first: [], last: [], seen: 0 };
        entries.set(detach(sig), entry);
      }
      entry.seen++;

      const firstLimit = event.level === "WARN" ? FIRST_PER_PATTERN_WARN : FIRST_PER_PATTERN;
      const overCap = retained >= MAX_RETAINED_TOTAL;

      // Sempre guarda ao menos uma ocorrência por padrão (até o teto absoluto).
      if (entry.first.length === 0 && retained < HARD_CAP_TOTAL) {
        entry.first.push(keep(event));
        retained++;
        return;
      }
      if (!overCap && entry.first.length < firstLimit) {
        entry.first.push(keep(event));
        retained++;
        return;
      }
      // Além das primeiras: mantém só as últimas (a mais antiga sai quando entra uma nova).
      sampled = true;
      if (entry.last.length < LAST_PER_PATTERN) {
        if (!overCap) {
          entry.last.push(keep(event));
          retained++;
        } else if (entry.last.length > 0) {
          entry.last.shift();
          entry.last.push(keep(event));
        }
        return;
      }
      entry.last.shift();
      entry.last.push(keep(event));
    },
    events() {
      const all: LogEvent[] = [];
      for (const e of entries.values()) all.push(...e.first, ...e.last);
      return all.sort((a, b) => a.line - b.line);
    },
    sampled: () => sampled,
  };
}
