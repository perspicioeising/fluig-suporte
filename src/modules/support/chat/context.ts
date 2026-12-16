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
export function buildLogChatContext(pkg: EvidencePackage, question: string): string {
  const parts: string[] = [];
  parts.push(buildEvidenceText(pkg).slice(0, MAX_EVIDENCE_CHARS));

  const events = pkg.logAnalysis?.keptErrorEvents ?? [];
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
