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
import { fold, type SearchHit, type SearchTerm, type TermResult } from "../full-search";
import { SCRIPT_FRAME } from "./request-trace";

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
/** No máximo quantas frases da pergunta são procuradas no arquivo. */
export const MAX_PHRASES = 5;
/** Espaço de todas as seções de busca juntas no contexto. */
const SEARCH_CHARS = 16_000;
const MAX_SAMPLES = 30;
/** Espaço do rastro das solicitações (as duas juntas). */
const TRACE_CHARS = 16_000;
const MAX_THREAD_ERRORS = 6;
/** Janela para ligar um erro à linha encontrada pela mesma thread. */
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
  // Documento, pasta, formulário (ficha/card): ids curtos também (a partir de 3 dígitos).
  const doc = /(?:documento|documentid|doc\.?|pasta|folder|formul[aá]rio|ficha|card(?:id)?|cardindex)\s*(?:id|n[ºo°]\.?|n[uú]mero|c[oó]digo)?\s*[:=#]?\s*(\d{3,9})(?![\d.,:/-]*\d)/gi;
  for (const m of question.matchAll(doc)) add(m[1]);
  for (const m of question.matchAll(/(?<![\w.,:/-])(\d{6,9})(?![\w]|[.,:/-]\d)/g)) {
    if (!UNIT.test(question.slice((m.index ?? 0) + m[0].length))) add(m[1]);
  }
  return ids.slice(0, MAX_REQUEST_IDS);
}

/** Palavras de conversa (pergunta, pedido) que não vêm do log. */
const TALK = new Set([
  ...STOPWORDS,
  "a", "o", "e", "de", "do", "da", "em", "no", "na", "um", "os", "as", "ao", "aos", "se", "me", "eu", "ele", "ela", "vc", "voce", "voces",
  "estou", "esta", "estao", "tenho", "temos", "ter", "isso", "disso", "nisso", "quantas", "quantos", "quanto", "mensagem", "mensagens",
  "registro", "registros", "linha", "linhas", "relacionado", "relacionados", "relacionada", "relacionadas", "identifica", "identificar",
  "consegue", "conseguem", "localiza", "localizar", "encontra", "encontrar", "aparece", "aparecem", "traga", "traz", "mostre", "mostra",
  "liste", "lista", "diagnostico", "possivel", "solucao", "referente", "favor", "ajuda", "preciso", "gostaria", "saber", "fluig", "nao",
  "sim", "ou", "seja", "qualquer", "todos", "todas", "tudo", "ver", "veja", "existe", "existem", "ha", "dele", "dela", "deles", "dessa", "desse",
]);
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/**
 * Trechos da pergunta que parecem texto do log, para procurar no arquivo inteiro: o que está entre
 * aspas e os pedaços (separados por "?", ":", " - ", quebra de linha) com pelo menos 3 palavras e
 * pouca conversa ("quantas mensagens você identifica" fica de fora). Nomes de classe e exceção
 * (com.x.Y, java.lang.Exception) entram sozinhos. Os mais longos primeiro.
 */
export function searchPhrasesIn(question: string): string[] {
  const out: string[] = [];
  const add = (raw: string) => {
    const p = raw.replace(/\s+/g, " ").replace(/^[\s"'“”‘’«».,;:-]+|[\s"'“”‘’«».,;:-]+$/g, "").trim();
    if (p.length < 6 || p.length > 160) return;
    if (out.some((x) => norm(x) === norm(p))) return;
    out.push(p);
  };
  // Identificadores podem ser curtos (ex.: "dsCep"), mas uma palavra só.
  const addId = (id: string) => {
    if (id.length >= 4 && id.length <= 120 && !out.some((x) => norm(x) === norm(id))) out.push(id);
  };
  const QUOTED = /["“”«]([^"“”«»\n]{4,200})["“”»]/g;
  for (const m of question.matchAll(QUOTED)) add(m[1]);
  // Identificadores soltos (sem aspas): nome de dataset, e-mail e login de usuário.
  for (const id of identifiersIn(question)) addId(id);
  for (const m of question.matchAll(/\b(?:[a-z]\w*\.){2,}[A-Z]\w+(?:Exception|Error)?\b/g)) add(m[0]);
  // O que está entre aspas já entrou inteiro; o resto da frase é dividido em pedaços.
  const pieces = question.replace(QUOTED, " ; ").split(/\?|\n|;|:\s|\s-\s|\.\s/);
  for (const piece of pieces) {
    const words = norm(piece).split(/[^a-z0-9_$.#]+/).filter(Boolean);
    if (words.length < 3) continue;
    // Pedaço que é só número + conversa (ex.: "5126674 com o erro no"): o número já é buscado à parte.
    const content = words.filter((w) => !TALK.has(w) && !/^\d+$/.test(w));
    if (content.length < 2 || content.length / words.length < 0.5) continue;
    add(piece);
  }
  return out.sort((a, b) => b.length - a.length).slice(0, MAX_PHRASES);
}

/** Palavras depois de "dataset"/"usuário" que são conversa, não nome. */
const NOT_ID = new Set(["de", "do", "da", "dos", "das", "que", "esta", "está", "estao", "estão", "nao", "não", "com", "sem", "para", "customizado", "interno", "avancado", "avançado", "novo", "admin", "logado", "fluig"]);

/**
 * Identificadores na pergunta que valem uma busca no arquivo, mesmo sem aspas: nome de dataset
 * ("dataset dsClientes", "dsClientes"), e-mail e login de usuário ("usuário joao.silva").
 */
export function identifiersIn(question: string): string[] {
  const out: string[] = [];
  const add = (s: string) => {
    const v = s.replace(/[.,;:!?)]+$/, "");
    if (v.length >= 4 && !NOT_ID.has(v.toLowerCase()) && !out.includes(v)) out.push(v);
  };
  for (const m of question.matchAll(/\bdatasets?\s+["']?([A-Za-z_][\w$-]{2,})/gi)) add(m[1]);
  for (const m of question.matchAll(/\b(ds[A-Z_][\w$]{2,})\b/g)) add(m[1]);
  for (const m of question.matchAll(/\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g)) add(m[0]);
  for (const m of question.matchAll(/\b(?:usu[aá]rio|user|login|matr[ií]cula|colleague(?:id)?)\s*[:=]?\s*["']?([A-Za-z][\w.-]{2,}(?:@[\w.-]+)?)/gi)) add(m[1]);
  return out.slice(0, 3);
}

/**
 * Sinais de queda que o assistente procura sozinho no arquivo, sem o analista pedir: quando a
 * pergunta trata de reinício, falha ao subir, queda, lentidão ou memória, ou quando a análise já
 * achou reinícios ou falta de memória. Assim o "Próximo passo" nunca é "procure o OOM no log".
 */
export function crashSignalTexts(question: string, opts: { restarts: number; hasMemoryFinding: boolean }): string[] {
  const q = normalize(question);
  const asked = /inici|reinici|subir|sobe\b|subindo|caiu|queda|cai\b|travou|trava|parou|crash|memoria|heap|outofmemory|\boom\b|lent|demora/.test(q);
  if (!asked && opts.restarts === 0 && !opts.hasMemoryFinding) return [];
  return ["OutOfMemoryError"];
}

/** Resultado de um termo buscado, pronto para o contexto (o que foi lido e o que foi achado). */
export type LogSearchSection = {
  result: TermResult;
  /** "arquivo": o log inteiro foi lido; "guardados": só os erros/avisos retidos (arquivo fora da aba). */
  source: "arquivo" | "guardados";
  /** Parou por tempo nesta linha (o resto do arquivo não foi lido). */
  stoppedAtLine?: number;
  /** Parte do arquivo lida (0 a 100) quando a leitura parou por tempo (busca em paralelo). */
  readPercent?: number;
  /** Rastro da solicitação (execução completa na thread, lida do arquivo): só para números. */
  trace?: string;
};

/** Sem o arquivo: a mesma busca nos erros e avisos guardados pela análise. */
export function searchRetained(events: LogEvent[], terms: SearchTerm[], maxHits = 2000): TermResult[] {
  return terms.map((term) => {
    const r: TermResult = { term, total: 0, byLevel: {}, byHour: {}, byCategory: {}, first: null, last: null, hits: [], tail: [], groups: [], ungrouped: 0 };
    for (const e of events) {
      const text = e.detail ? `${e.message}\n${e.detail}` : e.message;
      if (!term.test(text, fold(text), { level: e.level })) continue;
      // Mesmo formato da linha do arquivo (o cabeçalho é reconhecido na hora de mostrar).
      const raw = `${e.timestamp.replace("T", " ").replace(".", ",")} ${e.level} [${e.category}] ${e.thread ? `(${e.thread}) ` : ""}${e.message}`;
      const hit: SearchHit = { line: e.line, epochMs: e.epochMs, timestamp: e.timestamp, level: e.level, category: e.category, thread: e.thread || null, text: raw.slice(0, 600) };
      r.total++;
      r.byLevel[e.level] = (r.byLevel[e.level] ?? 0) + 1;
      r.byHour[e.timestamp.slice(0, 13)] = (r.byHour[e.timestamp.slice(0, 13)] ?? 0) + 1;
      r.byCategory[e.category] = (r.byCategory[e.category] ?? 0) + 1;
      r.first ??= hit;
      r.last = hit;
      if (r.hits.length < maxHits) r.hits.push(hit);
    }
    return r;
  });
}

const isProblem = (level: string | null) => level === "ERROR" || level === "FATAL" || level === "WARN";
/**
 * Formato da mensagem: sem data, nível, categoria e thread, sem números, ids, e-mails e nomes
 * próprios depois de "=" (linhas que só mudam o valor viram a mesma). Mantém o texto até o fim, onde
 * costuma estar o que diferencia uma mensagem da outra ("...: Fornecedor não localizado").
 */
const shape = (t: string) =>
  t
    .replace(HEADER, "")
    .replace(/[\w.+-]+@[\w.-]+/g, "@")
    // Ids com letras e números (usuário, sessão) e números viram "#".
    .replace(/\b\w*\d\w*\b/g, "#")
    // Até onde costuma ir a mensagem; depois vêm campos por linha (destinatário, URL...).
    .slice(0, 320);

/**
 * Amostra para a IA: erros e avisos primeiro; depois linhas espalhadas pelo período todo (começo,
 * meio e fim), sem repetir o mesmo formato de mensagem; completa com as primeiras e as últimas.
 * Na ordem do arquivo.
 */
function pickSamples(r: TermResult, max: number): SearchHit[] {
  const all = [...r.hits, ...r.tail.filter((t) => !r.hits.some((h) => h.line === t.line))];
  if (all.length <= max) return all;
  const keep = new Map<number, SearchHit>();
  for (const h of all.filter((x) => isProblem(x.level)).slice(0, Math.floor(max / 3))) keep.set(h.line, h);
  const stride = Math.max(1, Math.floor(all.length / (max * 2)));
  const spread = all.filter((_, i) => i % stride === 0);
  // Um de cada formato primeiro; depois completa com linhas espalhadas pelo período.
  const seen = new Set<string>();
  for (const h of spread) {
    if (keep.size >= max - 4) break;
    const s = shape(h.text);
    if (seen.has(s)) continue;
    seen.add(s);
    keep.set(h.line, h);
  }
  for (const h of [...all.slice(0, 2), ...all.slice(-2)]) if (keep.size < max) keep.set(h.line, h);
  for (const h of spread) {
    if (keep.size >= max) break;
    keep.set(h.line, h);
  }
  return [...keep.values()].sort((a, b) => a.line - b.line);
}

/** Formatos de mensagem diferentes e quantas linhas de cada (entre as linhas guardadas da busca). */
function formatsOf(r: TermResult, max = 8): { count: number; example: SearchHit }[] {
  const by = new Map<string, { count: number; example: SearchHit }>();
  for (const h of [...r.hits, ...r.tail]) {
    const s = shape(h.text);
    const g = by.get(s);
    if (g) g.count++;
    else by.set(s, { count: 1, example: h });
  }
  return [...by.values()].sort((a, b) => b.count - a.count).slice(0, max);
}

const when = (t: string | null) => (t ? `${t.slice(8, 10)}/${t.slice(5, 7)} ${t.slice(11, 19)}` : "");
/** Data, hora, nível, categoria e thread no começo da linha (thread pode ter parênteses dentro). */
const HEADER = /^(?:\d{4}-\d{2}-\d{2} )?\d{2}:\d{2}:\d{2}[,.]\d{3}\s+[A-Z]+\s+\[[^\]]*\]\s+(?:\((?:[^()]|\([^()]*\))*\)\s+)?/;

/**
 * Seção do contexto para um termo buscado: total, níveis, período, distribuição por hora,
 * categorias, amostra variada e erros da mesma thread perto das linhas achadas. Diz com clareza o
 * que foi lido e quando nada foi achado, para a IA não afirmar que "não está no log" sem ter procurado.
 */
export function renderSearchSection(s: LogSearchSection, events: LogEvent[], budget = 7_000): string {
  const r = s.result;
  const what = r.term.kind === "numero" ? `o número ${r.term.label}` : `"${r.term.label}"`;
  const scope =
    s.source === "arquivo"
      ? s.readPercent !== undefined && s.readPercent < 100
        ? `${s.readPercent}% do arquivo lido; o resto não foi lido por tempo, então os totais são parciais`
        : s.stoppedAtLine
          ? `arquivo lido até a linha ${s.stoppedAtLine}; o resto não foi lido por tempo`
          : "arquivo inteiro, todos os níveis, inclusive INFO"
      : "o arquivo não está aberto nesta aba: só nos erros e avisos guardados pela análise";
  const head = `## Busca no log por ${what} (${scope})`;
  if (r.total === 0) return `${head}\nNenhuma linha contém ${what} (sem diferenciar maiúsculas nem acentos).`;

  const levels = Object.entries(r.byLevel)
    .sort((a, b) => b[1] - a[1])
    .map(([l, n]) => `${l} ${n}`)
    .join(", ");
  const hours = Object.entries(r.byHour).sort((a, b) => a[0].localeCompare(b[0]));
  const days = new Set(hours.map(([h]) => h.slice(0, 10))).size;
  const perHour = hours.map(([h, n]) => `${days > 1 ? `${h.slice(8, 10)}/${h.slice(5, 7)} ` : ""}${h.slice(11, 13)}h: ${n}`).join(" · ");
  const cats = Object.entries(r.byCategory)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([c, n]) => `${c} (${n})`)
    .join(", ");
  const facts = [
    `${r.total.toLocaleString("pt-BR")} linha(s) contêm ${what}: ${levels || "sem nível"}.`,
    r.first && r.last ? `Primeira: [L${r.first.line}] ${when(r.first.timestamp)} · última: [L${r.last.line}] ${when(r.last.timestamp)}.` : "",
    perHour ? `Por hora: ${perHour}.` : "",
    cats ? `Categorias: ${cats}.` : "",
  ].filter(Boolean);

  // Compacto: o cabeçalho (data, categoria, thread) ocupa muito e cortava o fim da mensagem.
  const render = (h: SearchHit, chars: number) => {
    const own = HEADER.exec(h.text);
    const body = (own ? h.text.slice(own[0].length) : h.text).replace(/\s+/g, " ").trim();
    const cat = h.category ? ` [${h.category.split(".").slice(-1)[0]}]` : "";
    const thread = h.thread ? ` (${h.thread.length > 40 ? `${h.thread.slice(0, 40)}…` : h.thread})` : "";
    return `[L${h.line}] ${when(h.timestamp)} ${h.level ?? ""}${cat}${thread}${own ? "" : " ↳"} ${body.slice(0, chars)}`;
  };

  let used = facts.join("\n").length;
  const formats = r.total > 1 ? formatsOf(r) : [];
  const counted = r.hits.length + r.tail.length;
  const formatLines: string[] = [];
  if (formats.length > 1) {
    for (const f of formats) {
      const text = `- ${f.count.toLocaleString("pt-BR")}× ${render(f.example, 440)}`;
      if (used + text.length > budget / 2) break;
      formatLines.push(text);
      used += text.length;
    }
  }
  const lines: string[] = [];
  for (const h of pickSamples(r, MAX_SAMPLES)) {
    const text = render(h, 360);
    if (used + text.length > budget) break;
    lines.push(text);
    used += text.length;
  }
  const parts = [head, ...facts];
  if (formatLines.length > 0) {
    parts.push(
      `Formatos de mensagem (linhas que só mudam números contam juntas${counted < r.total ? `; contados nas ${counted.toLocaleString("pt-BR")} linhas guardadas da busca` : ""}):`,
      formatLines.join("\n"),
    );
  }
  parts.push(`Amostra (${lines.length} de ${r.total.toLocaleString("pt-BR")}, espalhada pelo período):`, lines.join("\n"));

  // Erros da mesma thread perto das linhas achadas (o erro costuma não repetir o termo).
  const anchors = [...r.hits.slice(0, 200), ...r.tail].filter((h): h is SearchHit & { thread: string; epochMs: number } => !!h.thread && h.epochMs !== null);
  if (anchors.length > 0) {
    const found = new Set(r.hits.map((h) => h.line));
    const related = events
      .filter((e) => !found.has(e.line) && isProblem(e.level))
      .filter((e) => anchors.some((a) => a.thread === e.thread && Math.abs(e.epochMs - a.epochMs) <= THREAD_WINDOW_MS))
      .slice(0, MAX_THREAD_ERRORS);
    parts.push(
      related.length > 0
        ? `Erros e avisos guardados na mesma thread, a até 2 min dessas linhas:\n${related.map(renderEvent).join("\n")}`
        : "Nenhum erro ou aviso guardado na mesma thread a até 2 min dessas linhas.",
    );
  }
  return parts.join("\n");
}

/** Espaço de cada seção: os termos achados dividem o total; os sem resultado ocupam uma linha. */
export function renderSearchSections(sections: LogSearchSection[], events: LogEvent[], total = SEARCH_CHARS): string[] {
  const withHits = sections.filter((s) => s.result.total > 0).length || 1;
  const budget = Math.max(2_500, Math.floor(total / withHits));
  return sections.map((s) => renderSearchSection(s, events, budget));
}

/** "[L123] 10:20:08 ERROR [categoria] mensagem" + as linhas "Caused by" (causa raiz costuma estar nelas). */
export function renderEvent(e: LogEvent): string {
  const head = `[L${e.line}] ${formatLogTime(e.epochMs)} ${e.level}${e.rawLevel ? ` (${e.rawLevel})` : ""} [${e.category}] ${e.message.replace(/\s+/g, " ").slice(0, MAX_EVENT_MESSAGE)}`;
  const detail = e.detail.split("\n").map((l) => l.trim());
  const all = detail.filter((l) => l.startsWith("Caused by:"));
  // A causa raiz é a ÚLTIMA "Caused by": com cadeia longa, a primeira e as últimas.
  const caused = (all.length > MAX_CAUSED_BY ? [all[0], ...all.slice(-(MAX_CAUSED_BY - 1))] : all).map((l) => `   ↳ ${l.slice(0, 260)}`);
  // Onde no script do cliente (evento, dataset, formulário) e em qual linha.
  const frames = detail.filter((l) => l.startsWith("at ") && SCRIPT_FRAME.test(l)).slice(0, 2).map((l) => `     ${l.slice(0, 200)}  ← script`);
  return [head, ...caused, ...frames].join("\n");
}

/** Texto completo de contexto enviado ao servidor junto da pergunta. */
export function buildLogChatContext(pkg: EvidencePackage, question: string, searches: LogSearchSection[] = []): string {
  const parts: string[] = [];
  // Com o rastro de uma solicitação, ele vem primeiro (é o diagnóstico pedido) e o resto encolhe
  // para o total caber no limite do pedido (44 mil caracteres).
  const traces = searches.map((s) => s.trace).filter((t): t is string => !!t);
  const traceChars = traces.length > 0 ? TRACE_CHARS : 0;
  parts.push(buildEvidenceText(pkg).slice(0, traces.length > 0 ? 11_000 : MAX_EVIDENCE_CHARS));
  if (traces.length > 0) parts.push(traces.join("\n\n").slice(0, traceChars));

  const events = pkg.logAnalysis?.keptErrorEvents ?? [];
  parts.push(...renderSearchSections(searches, events, traces.length > 0 ? 8_000 : SEARCH_CHARS));
  const eventsChars = traces.length > 0 ? 5_000 : MAX_EVENTS_CHARS;
  if (events.length > 0) {
    let used = 0;
    const lines: string[] = [];
    for (const e of pickRelevantEvents(events, question)) {
      const text = renderEvent(e);
      if (used + text.length > eventsChars) break;
      lines.push(text);
      used += text.length;
    }
    if (lines.length > 0) {
      parts.push("## Eventos do log relacionados à pergunta (cite pela linha, ex.: [L123])");
      parts.push(lines.join("\n"));
    }
  }
  // Teto do pedido no servidor: 44 mil caracteres.
  return parts.join("\n\n").slice(0, MAX_CONTEXT_CHARS);
}

export const MAX_CONTEXT_CHARS = 43_500;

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
