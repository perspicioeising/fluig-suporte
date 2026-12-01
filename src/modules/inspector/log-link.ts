import type { LogEvent, LogLevel } from "@/modules/support/log-parser";
import type { RequestReport } from "./request";

/**
 * Liga uma solicitação ao server.log analisado: linhas que citam o número da solicitação ou o
 * código do processo, e erros/avisos registrados perto de cada movimentação. Funções puras
 * (a leitura do arquivo fica em log-link-scan.ts).
 */

/** Janela em volta de cada movimentação para procurar erros e avisos. */
export const NEAR_WINDOW_MS = 2 * 60_000;
export const MAX_MATCHES = 300;

export type LogMatchKind = "solicitacao" | "processo" | "perto";

export type LogMatch = {
  line: number;
  epochMs: number | null;
  timestamp: string | null;
  level: LogLevel | null;
  kind: LogMatchKind;
  text: string;
  /** Movimentação mais próxima (só para "perto"). */
  movement?: string;
};

export type Movement = { epochMs: number; label: string };

export type LogLinkQuery = {
  requestId: number;
  processId: string | null;
  movements: Movement[];
};

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Fusos comuns do server.log, em minutos em relação ao UTC (o log não informa o fuso). */
export const LOG_OFFSETS = [
  { minutes: -300, label: "UTC−5 (Acre)" },
  { minutes: -240, label: "UTC−4 (Manaus)" },
  { minutes: -180, label: "UTC−3 (Brasília)" },
  { minutes: -120, label: "UTC−2 (Noronha)" },
  { minutes: 0, label: "UTC" },
] as const;

/**
 * Data da API no mesmo "relógio de parede" do log. O analisador trata a hora escrita no log como
 * se fosse UTC; a API do Fluig devolve o instante com deslocamento (ex.: "2026-11-24T14:44:49.000+0000").
 * Convertemos o instante para o fuso do log (`logOffsetMinutes`, ex.: −180 para Brasília). Sem
 * deslocamento na string, a hora escrita é usada como está.
 */
export function wallClockEpoch(iso: string | null, logOffsetMinutes: number): number | null {
  if (!iso) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.(\d{1,3})\d*)?(Z|([+-])(\d{2}):?(\d{2}))?$/.exec(iso.trim());
  if (!m) return null;
  const literal = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0), +(m[7] ?? "0").padEnd(3, "0"));
  if (!m[8]) return literal;
  const sourceOffset = m[8] === "Z" ? 0 : (m[9] === "-" ? -1 : 1) * (+m[10] * 60 + +m[11]);
  const instant = literal - sourceOffset * 60_000;
  return instant + logOffsetMinutes * 60_000;
}

/** Monta a consulta a partir da solicitação aberta no DevTools. */
export function queryFromReport(r: RequestReport, logOffsetMinutes: number): LogLinkQuery {
  const movements: Movement[] = [];
  const add = (iso: string | null, label: string) => {
    const at = wallClockEpoch(iso, logOffsetMinutes);
    if (at !== null) movements.push({ epochMs: at, label });
  };
  add(r.startDate, "Abertura da solicitação");
  for (const h of r.history) {
    if (h.type !== "MOVEMENT") continue;
    add(h.date, `${h.from?.name ?? "?"} → ${h.to?.name ?? "?"}${h.user?.name ? ` (${h.user.name})` : ""}`);
  }
  add(r.endDate, "Fim da solicitação");
  movements.sort((a, b) => a.epochMs - b.epochMs);
  return { requestId: r.id, processId: r.processId, movements };
}

export type LineMatcher = {
  /** Classifica uma linha; null quando não interessa. */
  match: (text: string, head: { epochMs: number; level: LogLevel } | null) => { kind: LogMatchKind; movement?: string } | null;
};

/** Unidades que indicam que o número é uma medida (tempo, tamanho, quantidade), não a solicitação. */
const UNIT = "(?:ms|s|seg|segundos?|min|minutos?|h|horas?|bytes?|b|kb|mb|gb|%|linhas?|registros?|rows?)\\b";

/**
 * O número sozinho dá falso positivo, então só vale quando não está colado a outros dígitos,
 * ponto ou vírgula decimal, e não vem seguido de unidade ("8642 ms", "8642 registros").
 * Processo: o código exato, sem pegar prefixos de outro.
 */
export function createMatcher(q: LogLinkQuery): LineMatcher {
  const num = new RegExp(`(?<![\\w.,:/-])${q.requestId}(?![\\w]|[.,:]\\d|\\s*${UNIT})`, "i");
  const proc = q.processId && q.processId.length >= 3 ? new RegExp(`(?<![\\w-])${escapeRe(q.processId)}(?![\\w-])`, "i") : null;
  const moves = q.movements;
  return {
    match(text, head) {
      if (num.test(text)) return { kind: "solicitacao" };
      if (proc?.test(text)) return { kind: "processo" };
      if (head && (head.level === "ERROR" || head.level === "FATAL" || head.level === "WARN") && moves.length > 0) {
        const near = nearestMovement(moves, head.epochMs);
        if (near) return { kind: "perto", movement: near.label };
      }
      return null;
    },
  };
}

/** Movimentação a até NEAR_WINDOW_MS do horário (busca binária: o histórico vem ordenado). */
export function nearestMovement(moves: Movement[], at: number): Movement | null {
  let lo = 0;
  let hi = moves.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (moves[mid].epochMs < at) lo = mid + 1;
    else hi = mid;
  }
  let best: Movement | null = null;
  for (const i of [lo - 1, lo]) {
    const m = moves[i];
    if (m && Math.abs(m.epochMs - at) <= NEAR_WINDOW_MS && (!best || Math.abs(m.epochMs - at) < Math.abs(best.epochMs - at))) best = m;
  }
  return best;
}

/** Sem o arquivo carregado: procura só nos erros e avisos guardados pela análise. */
export function matchRetainedEvents(events: LogEvent[], q: LogLinkQuery): LogMatch[] {
  const matcher = createMatcher(q);
  const out: LogMatch[] = [];
  for (const e of [...events].sort((a, b) => a.line - b.line)) {
    const text = e.detail ? `${e.message}\n${e.detail}` : e.message;
    const hit = matcher.match(text, { epochMs: e.epochMs, level: e.level });
    if (!hit) continue;
    out.push({ line: e.line, epochMs: e.epochMs, timestamp: e.timestamp, level: e.level, text: e.message, ...hit });
    if (out.length >= MAX_MATCHES) break;
  }
  return out;
}

export function countByKind(matches: LogMatch[]): Record<LogMatchKind, number> {
  const c: Record<LogMatchKind, number> = { solicitacao: 0, processo: 0, perto: 0 };
  for (const m of matches) c[m.kind]++;
  return c;
}

/** Período coberto pelo log x período da solicitação: avisa quando não se sobrepõem. */
export function coversRequest(logFrom: number | null, logTo: number | null, q: LogLinkQuery): boolean | null {
  if (logFrom === null || logTo === null || q.movements.length === 0) return null;
  const first = q.movements[0].epochMs - NEAR_WINDOW_MS;
  const last = q.movements[q.movements.length - 1].epochMs + NEAR_WINDOW_MS;
  return last >= logFrom && first <= logTo;
}
