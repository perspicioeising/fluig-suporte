/**
 * Rastro de uma solicitação no log, para o diagnóstico "cirúrgico" do assistente: em vez de uma
 * amostra espalhada das linhas que citam o número, a execução inteira em ordem, na thread que
 * processou a solicitação (o erro do evento costuma vir logo depois, sem o número), com o stack
 * trace enxuto (causa raiz e linhas do script) e os fatos que o Fluig grava na linha da solicitação
 * (processo, versão, estados, evento). Funções puras; a leitura do arquivo fica em quem chama.
 */
import type { SearchHit } from "../full-search";

/** Uma execução: linhas da mesma thread que citam o número, próximas no tempo e no arquivo. */
export type TraceRun = { thread: string; fromLine: number; toLine: number; startMs: number | null; endMs: number | null; hitLines: number[]; problem: boolean };

/** Intervalo máximo entre duas linhas da mesma execução. */
const GAP_MS = 2 * 60_000;
const GAP_LINES = 20_000;
/** Linhas lidas depois da última citação (o erro do evento vem sem o número). */
export const TRACE_AFTER_LINES = 600;
/** Teto de linhas lidas por execução (logs muito movimentados intercalam várias threads). */
export const TRACE_MAX_LINES = 2_500;

const isProblem = (level: string | null) => level === "ERROR" || level === "FATAL" || level === "WARN";

/** Agrupa as linhas achadas em execuções (thread + proximidade), na ordem do arquivo. */
export function traceRuns(hits: SearchHit[]): TraceRun[] {
  const runs: TraceRun[] = [];
  const open = new Map<string, TraceRun>();
  for (const h of [...hits].sort((a, b) => a.line - b.line)) {
    const thread = h.thread ?? "";
    const cur = open.get(thread);
    const near =
      cur &&
      h.line - cur.toLine <= GAP_LINES &&
      (h.epochMs === null || cur.endMs === null || h.epochMs - cur.endMs <= GAP_MS);
    if (cur && near) {
      cur.toLine = h.line;
      cur.endMs = h.epochMs ?? cur.endMs;
      cur.hitLines.push(h.line);
      cur.problem ||= isProblem(h.level);
    } else {
      const run: TraceRun = { thread, fromLine: h.line, toLine: h.line, startMs: h.epochMs, endMs: h.epochMs, hitLines: [h.line], problem: isProblem(h.level) };
      runs.push(run);
      open.set(thread, run);
    }
  }
  return runs;
}

/**
 * Execuções para detalhar: as que têm erro/aviso primeiro (é delas que se pede diagnóstico), depois
 * as mais recentes. Na ordem do arquivo.
 */
export function pickRuns(runs: TraceRun[], max = 2): TraceRun[] {
  return [...runs]
    .sort((a, b) => Number(b.problem) - Number(a.problem) || b.toLine - a.toLine)
    .slice(0, max)
    .sort((a, b) => a.fromLine - b.fromLine);
}

/** Intervalo de linhas a ler para uma execução. */
export function runRange(run: TraceRun): { from: number; to: number } {
  const from = Math.max(1, run.fromLine - 2);
  return { from, to: Math.min(run.toLine + TRACE_AFTER_LINES, from + TRACE_MAX_LINES) };
}

/** Fatos da linha de log da solicitação ("[Solicitação: N] - Processo: X - versão: V - ..."). */
export type RequestFacts = {
  process?: string;
  version?: string;
  user?: string;
  fromState?: string;
  toState?: string;
  event?: string;
  activity?: string;
  document?: string;
  docVersion?: string;
  dataset?: string;
  tenant?: string;
};

/** Fatos que aparecem em qualquer linha (documento, dataset, usuário, empresa), não só na da solicitação. */
const ANY_RES: [keyof RequestFacts, RegExp][] = [
  ["document", /\b(?:documentId|documento|document(?:PK)?\.?documentId)\s*[:=]\s*(\d{1,9})\b/i],
  ["docVersion", /\b(?:documentVersion|version|vers[aã]o do documento)\s*[:=]\s*(\d{1,6})\b/i],
  ["dataset", /\b(?:datasetId|datasetName|dataset)\s*[:=]\s*["']?([A-Za-z_][\w$-]{2,})/i],
  ["dataset", /\bgetDataset\(\s*["']([A-Za-z_][\w$-]{2,})["']/],
  ["dataset", /\[DATASET\s+([A-Za-z_][\w$-]{2,})\]/i],
  ["dataset", /DatasetFactory\.getDataset\.([A-Za-z_][\w$-]{2,})/],
  // Monitor JSChronos: "Process id =  X , Process Version = 31".
  ["process", /\bProcess id\s*=\s*([\w.$-]+)/i],
  ["version", /\bProcess Version\s*=\s*(\d+)/i],
  ["user", /\b(?:userCode|colleagueId|login|userId|username|usu[aá]rio)\s*[:=]\s*["']?([\w.@-]{3,})/i],
  ["tenant", /\btenant(?:Id)?\s*[:=]\s*(\d{1,6})\b/i],
];

const FACT_RES: [keyof RequestFacts, RegExp][] = [
  ["process", /Processo\s*:\s*([\w.$-]+)/i],
  ["version", /vers[aã]o\s*:\s*(\d+)/i],
  ["user", /Usu[aá]rio Executor\s*:\s*([^\s-][^-]*?)\s*(?:-|$)/i],
  ["fromState", /Estado atual\s*:\s*(\d+)/i],
  ["toState", /Estado destino\s*:\s*(\d+)/i],
  ["event", /(?:Executando|Execu[cç][aã]o do) evento\s*:?\s*([\w$]+(?:\.[\w$]+)*)/i],
  ["activity", /Atividade\s*:\s*([^-]+?)\s*(?:-|$)/i],
];

export function requestFacts(lines: string[]): RequestFacts {
  const out: RequestFacts = {};
  for (const line of lines) {
    if (/Solicita[cç][aã]o\s*:?\s*\d/i.test(line) || /Executando evento/i.test(line)) {
      for (const [key, re] of FACT_RES) {
        if (out[key]) continue;
        const m = re.exec(line);
        if (m) out[key] = m[1].trim();
      }
    }
    for (const [key, re] of ANY_RES) {
      if (out[key]) continue;
      const m = re.exec(line);
      if (m) out[key] = m[1].trim();
    }
  }
  return out;
}

/** Cabeçalho da linha do log: nível, categoria e thread (a thread pode ter parênteses dentro). */
const HEAD = /^(?:\d{4}-\d{2}-\d{2} )?(\d{2}:\d{2}:\d{2})[,.]\d{3}\s+([A-Z]+)\s+\[([^\]]*)\]\s+(?:\(((?:[^()]|\([^()]*\))*)\)\s+)?/;

/**
 * Linha do stack trace que aponta o script do cliente (evento, dataset, formulário) e a linha dele:
 * é o que diz ONDE corrigir. Rhino/Nashorn, "<eval>", "arquivo.js:23" e "evento#23".
 */
export const SCRIPT_FRAME =
  /<eval>|<Unknown source>|\.js:\d+|#\d+\)|org\.mozilla\.javascript\.gen|jdk\.nashorn\.internal\.scripts|\b(?:beforeStateEntry|afterStateEntry|beforeStateLeave|afterStateLeave|beforeTaskSave|afterTaskSave|beforeTaskComplete|afterTaskComplete|beforeTaskCreate|afterTaskCreate|afterProcessCreate|afterProcessFinish|beforeCancelProcess|afterCancelProcess|validateForm|displayFields|enableFields|inputFields|createDataset|servicetask\w*|onNotify|subProcessCreated)\b/;

/** Linha de stack trace (com ou sem o cabeçalho do log). */
const STACK_LINE = /^(?:at |Caused by:|\.\.\. \d+ more)/;

const MAX_LINE = 400;
const clip = (s: string, n = MAX_LINE) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** Linha do rastro já formatada (ainda sem o corte por espaço). */
type Entry = { text: string; error: boolean };

/** Formato da linha para juntar repetições seguidas ("(+12 iguais)"): sem números nem ids. */
const shapeOf = (cat: string, msg: string) => `${cat} ${msg.replace(/\b\w*\d\w*\b/g, "#").slice(0, 160)}`;

/**
 * Texto da execução para a IA: as linhas da thread do termo em ordem (todos os níveis), e de cada
 * stack trace só a mensagem, as linhas do script do cliente, as primeiras linhas "at" e TODAS as
 * "Caused by" (a causa raiz é a última). Linhas de outras threads ficam de fora; linhas iguais em
 * sequência viram uma só. Quando não cabe, o espaço vai para o começo e para a região do primeiro
 * erro (o diagnóstico está ali), com o aviso de quantas linhas ficaram de fora.
 */
export function renderRun(run: TraceRun, startLine: number, lines: string[], budget: number): { text: string; facts: RequestFacts; truncated: boolean } {
  const entries: Entry[] = [];
  const own: string[] = [];
  let keep = false;
  let atShown = 0;
  let lastShape = "";
  let repeats = 0;
  const flushRepeats = () => {
    if (repeats > 0) entries.push({ text: `     (+${repeats} linha(s) iguais)`, error: false });
    repeats = 0;
  };
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const n = startLine + i;
    const head = HEAD.exec(raw);
    let t: string;
    if (head) {
      const thread = head[4] ?? "";
      const msg = raw.slice(head[0].length).replace(/\s+/g, " ").trim();
      // Stack trace impresso pelo stderr: cada "at ..." vira uma linha de log com cabeçalho.
      const frame = STACK_LINE.test(msg);
      if (!frame) {
        keep = thread === run.thread;
        atShown = 0;
      } else if (thread !== run.thread) continue;
      if (!keep) continue;
      if (!frame) {
        own.push(raw);
        const cat = head[3].split(".").slice(-1)[0];
        const hit = run.hitLines.includes(n);
        const shape = shapeOf(cat, msg);
        if (!hit && shape === lastShape) {
          repeats++;
          continue;
        }
        flushRepeats();
        lastShape = shape;
        const level = head[2];
        entries.push({ text: `[L${n}] ${head[1]} ${level} [${cat}]${hit ? "" : " ·"} ${clip(msg)}`, error: level === "ERROR" || level === "FATAL" || level === "SEVERE" });
        continue;
      }
      t = msg;
    } else {
      if (!keep) continue;
      t = raw.trim();
    }
    if (!t) continue;
    flushRepeats();
    lastShape = "";
    if (t.startsWith("Caused by:")) {
      atShown = 0;
      entries.push({ text: `   ↳ [L${n}] ${clip(t, 300)}`, error: true });
    } else if (t.startsWith("at ")) {
      if (SCRIPT_FRAME.test(t)) entries.push({ text: `     [L${n}] ${clip(t, 220)}  ← script`, error: true });
      else if (atShown < 2) {
        atShown++;
        entries.push({ text: `     ${clip(t, 180)}`, error: false });
      }
    } else if (!t.startsWith("...")) {
      // Continuação da mensagem (ex.: texto do erro do script, valores).
      own.push(t);
      entries.push({ text: `     ${clip(t, 300)}`, error: false });
    }
  }
  flushRepeats();
  const { text, truncated } = fitEntries(entries, budget);
  return { text, facts: requestFacts(own), truncated };
}

const size = (list: Entry[]) => list.reduce((n, e) => n + e.text.length + 1, 0);

/** Corta pelo espaço: tudo se couber; senão o começo (1/4) e, a partir de um pouco antes do 1º erro, o resto. */
function fitEntries(entries: Entry[], budget: number): { text: string; truncated: boolean } {
  if (size(entries) <= budget) return { text: entries.map((e) => e.text).join("\n"), truncated: false };
  const take = (list: Entry[], limit: number) => {
    const out: Entry[] = [];
    let used = 0;
    for (const e of list) {
      if (used + e.text.length + 1 > limit) break;
      out.push(e);
      used += e.text.length + 1;
    }
    return out;
  };
  const firstError = entries.findIndex((e) => e.error);
  if (firstError < 0) return { text: take(entries, budget).map((e) => e.text).join("\n"), truncated: true };
  const focusStart = Math.max(0, firstError - 15);
  const head = take(entries.slice(0, focusStart), Math.floor(budget / 4));
  const skipped = focusStart - head.length;
  const marker = skipped > 0 ? [{ text: `     … ${skipped} linha(s) da execução omitidas até perto do primeiro erro …`, error: false }] : [];
  const focus = take(entries.slice(focusStart), budget - size(head) - size(marker));
  return { text: [...head, ...marker, ...focus].map((e) => e.text).join("\n"), truncated: true };
}

/**
 * Como o termo aparece no título do rastro: "da solicitação 5243583", "do documento 4521",
 * "do dataset dsClientes", "do usuário joao.silva" ou "de “trecho”" (pelo que a pergunta diz).
 */
export function traceTitle(kind: string, label: string, question: string): string {
  const q = question.toLowerCase();
  const near = (re: RegExp) => new RegExp(`${re.source}[^\\n]{0,25}${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i").test(q);
  if (kind === "numero") {
    if (near(/(?:documento|documentid|doc\.?)/)) return `do documento ${label}`;
    if (near(/(?:pasta|folder)/)) return `da pasta ${label}`;
    if (near(/(?:formul[aá]rio|ficha|card)/)) return `do formulário/ficha ${label}`;
    return `da solicitação ${label}`;
  }
  if (/^ds[A-Z_]/.test(label) || near(/datasets?/)) return `do dataset ${label}`;
  if (/@/.test(label) || near(/(?:usu[aá]rio|user|login|matr[ií]cula|colleague)/)) return `do usuário ${label}`;
  return `de “${label.length > 60 ? `${label.slice(0, 60)}…` : label}”`;
}

/** Seção do contexto com o rastro de um termo (uma ou duas execuções). */
export function renderTraceSection(title: string, runs: { run: TraceRun; text: string; facts: RequestFacts; truncated: boolean }[], totalRuns: number): string {
  if (runs.length === 0) return "";
  const facts: RequestFacts = Object.assign({}, ...runs.map((r) => r.facts).reverse());
  const factLine = [
    facts.process && `processo ${facts.process}${facts.version ? ` versão ${facts.version}` : ""}`,
    facts.fromState && `estado atual ${facts.fromState}`,
    facts.toState && `estado destino ${facts.toState}`,
    facts.event && `evento ${facts.event}`,
    facts.activity && `atividade ${facts.activity}`,
    facts.user && `usuário ${facts.user}`,
    facts.document && `documento ${facts.document}${facts.docVersion ? ` versão ${facts.docVersion}` : ""}`,
    facts.dataset && `dataset ${facts.dataset}`,
    facts.tenant && `empresa (tenant) ${facts.tenant}`,
  ]
    .filter(Boolean)
    .join(" · ");
  // Número de solicitação: a solicitação "é processada" na thread; outros termos são só citados.
  const isRequest = title.startsWith("da solicitação");
  const parts = [
    `## Rastro ${title} (execução completa na thread ${isRequest ? "que a processou" : "das ocorrências com erro"}; linhas com " ·" não citam o termo, mas são da mesma thread logo depois)`,
    factLine ? `Fatos gravados pelo Fluig: ${factLine}.` : "",
    totalRuns > runs.length ? `Execuções com o termo no log: ${totalRuns}; detalhadas abaixo as ${runs.length} com erro ou mais recentes.` : "",
  ];
  for (const r of runs) {
    const span = r.run.startMs !== null && r.run.endMs !== null ? ` · ${Math.max(0, Math.round((r.run.endMs - r.run.startMs) / 1000))} s` : "";
    parts.push(`### Execução na thread ${r.run.thread || "(sem thread)"} (linhas ${r.run.fromLine}–${r.run.toLine}${span})${r.truncated ? " — cortada pelo tamanho" : ""}`, r.text);
  }
  return parts.filter(Boolean).join("\n");
}
