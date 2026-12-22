/**
 * Contexto do assistente de IA do log. Funções puras (rodam no navegador): montam o texto que
 * vai ao servidor com (1) o resumo da análise (ambiente, problemas, reinícios, lentidão, configs)
 * e (2) os eventos do log mais relacionados à pergunta, numerados por linha para a IA poder citar
 * "[L123]" e o explorador abrir exatamente aquele evento.
 *
 * O arquivo de log inteiro nunca sai do navegador: só o resumo e alguns eventos de erro/aviso
 * (com segredos ocultados no servidor antes de chegar ao modelo).
 */

import { buildEvidenceText, type EvidencePackage } from "../evidence";
import { formatLogTime } from "../format";
import type { LogEvent } from "../log-parser";

const STOPWORDS = new Set([
  "para", "como", "qual", "quais", "que", "com", "por", "uma", "uns", "umas", "dos", "das", "nos", "nas",
  "este", "esta", "esse", "essa", "isso", "aqui", "ali", "foi", "foram", "era", "sao", "ser", "tem", "tinha",
  "onde", "quando", "porque", "pode", "podem", "sobre", "entre", "mais", "menos", "muito", "algum", "alguma",
  "log", "erro", "erros", "aviso", "avisos", "ocorreu", "aconteceu", "acontece", "meu", "minha", "seu", "sua",
]);

const MAX_EVIDENCE_CHARS = 15_000;
const MAX_EVENTS_CHARS = 9_000;
const MAX_EVENT_MESSAGE = 260;
const MAX_CAUSED_BY = 4;

const normalize = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Palavras relevantes da pergunta (sem acento, sem stopwords). */
export function questionTerms(question: string): string[] {
  return [
    ...new Set(
      normalize(question)
        .split(/[^a-z0-9_.$]+/)
        .filter((w) => w.length >= 3 && !STOPWORDS.has(w)),
    ),
  ];
}

/** "10:20" na pergunta vira um filtro de horário (HH:MM) sobre os eventos. */
function timesIn(question: string): string[] {
  return [...question.matchAll(/\b(\d{1,2}):(\d{2})\b/g)].map((m) => `${m[1].padStart(2, "0")}:${m[2]}`);
}

/**
 * Escolhe os eventos mais relacionados à pergunta (palavra na mensagem/categoria/stack trace ou
 * horário citado). Sem nenhuma pista, devolve os erros mais recentes, para a IA sempre ter exemplos.
 */
export function pickRelevantEvents(events: LogEvent[], question: string, limit = 10): LogEvent[] {
  const terms = questionTerms(question);
  const times = timesIn(question);

  const scored = events
    .map((e) => {
      let score = 0;
      if (terms.length > 0) {
        const hay = normalize(`${e.message} ${e.category} ${e.detail.slice(0, 1500)}`);
        for (const t of terms) if (hay.includes(t)) score += 1;
      }
      if (times.length > 0) {
        const when = formatLogTime(e.epochMs);
        if (times.some((t) => when.includes(t))) score += 2;
      }
      return { e, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.e.line - b.e.line)
    .slice(0, limit)
    .map((x) => x.e);

  if (scored.length > 0) return scored;

  return events
    .filter((e) => e.level === "ERROR" || e.level === "FATAL")
    .sort((a, b) => b.epochMs - a.epochMs)
    .slice(0, Math.min(limit, 6))
    .sort((a, b) => a.line - b.line);
}

/** No máximo quantas solicitações citadas na pergunta são procuradas no arquivo. */
export const MAX_REQUEST_IDS = 2;
const MAX_REQUEST_LINES = 40;
const MAX_REQUEST_CHARS = 7_000;
const MAX_THREAD_ERRORS = 8;
/** Janela para ligar um erro à solicitação pela mesma thread. */
const THREAD_WINDOW_MS = 2 * 60_000;

/**
 * Números de solicitação citados na pergunta: depois de "solicitação", "processo", "instância",
 * "nº" ou "#" (4 a 9 dígitos), ou soltos com 6 a 9 dígitos. Ficam de fora horários, datas,
 * decimais e medidas ("8642 ms").
 */
export function requestIdsIn(question: string): number[] {
  const ids: number[] = [];
  const add = (s: string) => {
    const n = Number(s);
    if (Number.isSafeInteger(n) && n > 0 && !ids.includes(n)) ids.push(n);
  };
  const UNIT = /^\s*(?:ms|s|seg|segundos?|min|minutos?|h|horas?|bytes?|kb|mb|gb|%|linhas?|registros?)\b/i;
  const ctx = /(?:solicita[cç](?:[aã]o|[oõ]es)|processo|inst[aâ]ncia|processinstanceid|n[ºo°]\.?|n[uú]mero|#)[^\d\n]{0,15}?(\d{4,9})(?![\d.,:/-]*\d)/gi;
  for (const m of question.matchAll(ctx)) if (!UNIT.test(question.slice((m.index ?? 0) + m[0].length))) add(m[1]);
  for (const m of question.matchAll(/(?<![\w.,:/-])(\d{6,9})(?![\w]|[.,:/-]\d)/g)) {
    if (!UNIT.test(question.slice((m.index ?? 0) + m[0].length))) add(m[1]);
  }
  return ids.slice(0, MAX_REQUEST_IDS);
}

/** Linha do log que cita a solicitação (busca no arquivo inteiro ou nos erros guardados). */
export type RequestLine = { line: number; timestamp: string | null; level: string | null; text: string };

/** Resultado da busca de uma solicitação, para o contexto da IA. */
export type RequestLogHits = {
  id: number;
  lines: RequestLine[];
  /** "arquivo": o log inteiro foi lido; "guardados": só os erros/avisos retidos (arquivo fora da aba). */
  source: "arquivo" | "guardados";
  /** Parou antes do fim (limite de ocorrências ou de tempo). */
  truncated: boolean;
  /** Parou por tempo nesta linha (o resto do arquivo não foi lido). */
  stoppedAtLine?: number;
};

const THREAD_OF = /^\S+\s+\S+\s+\w+\s+\[[^\]]*\]\s+\(([^()]+)\)/;
const isProblem = (level: string | null) => level === "ERROR" || level === "FATAL" || level === "WARN";

/** Até MAX_REQUEST_LINES linhas: erros e avisos primeiro, depois as primeiras e as últimas, na ordem do arquivo. */
function pickRequestLines(lines: RequestLine[]): RequestLine[] {
  if (lines.length <= MAX_REQUEST_LINES) return lines;
  const keep = new Set<RequestLine>(lines.filter((l) => isProblem(l.level)).slice(0, MAX_REQUEST_LINES / 2));
  const rest = lines.filter((l) => !keep.has(l));
  const room = MAX_REQUEST_LINES - keep.size;
  for (const l of [...rest.slice(0, Math.ceil(room / 2)), ...rest.slice(-Math.floor(room / 2))]) keep.add(l);
  return lines.filter((l) => keep.has(l));
}

/**
 * Seção do contexto com as linhas que citam a solicitação e os erros da mesma thread a até 2 min
 * delas (o erro da atividade costuma não repetir o número). Diz com clareza quando nada foi achado
 * e o que foi lido, para a IA não afirmar que "o log não tem a solicitação" sem ter procurado.
 */
export function renderRequestHits(h: RequestLogHits, events: LogEvent[]): string {
  const scope =
    h.source === "arquivo"
      ? h.stoppedAtLine
        ? `busca no arquivo até a linha ${h.stoppedAtLine} (o resto não foi lido por tempo)`
        : "busca no arquivo inteiro, em todos os níveis, inclusive INFO"
      : "o arquivo não está aberto nesta aba: busca só nos erros e avisos guardados pela análise";
  const head = `## Linhas do log que citam a solicitação ${h.id} (${scope})`;
  if (h.lines.length === 0) return `${head}\nNenhuma linha cita ${h.id}.`;

  const picked = pickRequestLines(h.lines);
  const out: string[] = [];
  let used = 0;
  for (const l of picked) {
    // Linha de continuação (stack trace) não traz o horário: usa o do evento.
    const when = l.timestamp && !/^\d{4}-\d{2}-\d{2}/.test(l.text) ? `${l.timestamp.replace("T", " ").slice(0, 19)} ` : "";
    const text = `[L${l.line}] ${when}${l.text.replace(/\s+/g, " ").trim().slice(0, 300)}`;
    if (used + text.length > MAX_REQUEST_CHARS) break;
    out.push(text);
    used += text.length;
  }
  const total = h.truncated && !h.stoppedAtLine ? `${h.lines.length}+` : String(h.lines.length);
  const parts = [`${head}\n${total} linha(s); ${out.length < h.lines.length ? `mostrando ${out.length}` : "todas abaixo"}.`, out.join("\n")];

  // Erros da mesma thread perto das linhas da solicitação.
  const anchors = h.lines
    .map((l) => ({ thread: THREAD_OF.exec(l.text)?.[1], at: l.timestamp ? Date.parse(`${l.timestamp}Z`) : NaN }))
    .filter((a): a is { thread: string; at: number } => !!a.thread && Number.isFinite(a.at));
  if (anchors.length > 0) {
    const cited = new Set(h.lines.map((l) => l.line));
    const related = events
      .filter((e) => !cited.has(e.line) && isProblem(e.level))
      .filter((e) => anchors.some((a) => a.thread === e.thread && Math.abs(Date.parse(`${e.timestamp}Z`) - a.at) <= THREAD_WINDOW_MS))
      .slice(0, MAX_THREAD_ERRORS);
    parts.push(
      related.length > 0
        ? `Erros e avisos na mesma thread, a até 2 min dessas linhas:\n${related.map(renderEvent).join("\n")}`
        : "Nenhum erro ou aviso guardado na mesma thread a até 2 min dessas linhas.",
    );
  }
  return parts.join("\n");
}

/** "[L123] 10:20:08 ERROR [categoria] mensagem" + as linhas "Caused by" (causa raiz costuma estar nelas). */
export function renderEvent(e: LogEvent): string {
  const head = `[L${e.line}] ${formatLogTime(e.epochMs)} ${e.level}${e.rawLevel ? ` (${e.rawLevel})` : ""} [${e.category}] ${e.message.replace(/\s+/g, " ").slice(0, MAX_EVENT_MESSAGE)}`;
  const caused = e.detail
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.startsWith("Caused by:"))
    .slice(0, MAX_CAUSED_BY)
    .map((l) => `   ↳ ${l.slice(0, 220)}`);
  return [head, ...caused].join("\n");
}

/** Texto completo de contexto enviado ao servidor junto da pergunta. */
export function buildLogChatContext(pkg: EvidencePackage, question: string, requests: RequestLogHits[] = []): string {
  const parts: string[] = [];
  parts.push(buildEvidenceText(pkg).slice(0, MAX_EVIDENCE_CHARS));

  const events = pkg.logAnalysis?.keptErrorEvents ?? [];
  for (const h of requests) parts.push(renderRequestHits(h, events));
  if (events.length > 0) {
    let used = 0;
    const lines: string[] = [];
    for (const e of pickRelevantEvents(events, question)) {
      const text = renderEvent(e);
      if (used + text.length > MAX_EVENTS_CHARS) break;
      lines.push(text);
      used += text.length;
    }
    if (lines.length > 0) {
      parts.push("## Eventos do log relacionados à pergunta (cite pela linha, ex.: [L123])");
      parts.push(lines.join("\n"));
    }
  }
  return parts.join("\n\n");
}

/** Perguntas iniciais úteis, escolhidas a partir do que a análise realmente encontrou. */
export function suggestQuestions(pkg: EvidencePackage): string[] {
  const out: string[] = [];
  const log = pkg.logAnalysis;
  if (log) {
    if (log.summary.availability.restarts.length > 0) out.push("O que causou os reinícios do servidor?");
    const top = log.findings[0];
    if (top) out.push(`O que significa “${top.issue.title}” e como investigo?`);
    if (log.slowOperations.length > 0) out.push("Quais operações lentas devo investigar primeiro?");
    if (log.summary.errorGroups.length > 0) out.push("Quais erros mais se repetem e por quê?");
  }
  if (pkg.configs.length > 0) out.push("As configurações enviadas explicam os problemas do log?");
  out.push("Resuma os principais pontos para colar em um chamado.");
  return [...new Set(out)].slice(0, 4);
}

/** Números de linha citados como [L123] no texto (únicos, na ordem em que aparecem). */
export function citedLines(text: string): number[] {
  return [...new Set([...text.matchAll(/\[L(\d{1,9})\]/g)].map((m) => Number(m[1])))];
}

/**
 * Troca [L123] por links "#log-line-123" (só para linhas que existem entre os eventos retidos),
 * para o painel abrir o evento exato ao clicar. Não toca em blocos de código.
 */
export function linkLogCitations(text: string, knownLines: ReadonlySet<number>): string {
  return text
    .split(/(```[\s\S]*?```|`[^`\n]*`)/g)
    .map((part, i) => {
      if (i % 2 === 1) return part;
      return part.replace(/\[L(\d{1,9})\]/g, (match, n: string) =>
        knownLines.has(Number(n)) ? `[\\[L${n}\\]](#log-line-${n})` : match,
      );
    })
    .join("");
}
