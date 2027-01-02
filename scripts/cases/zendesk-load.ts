/**
 * Carga dos casos resolvidos do Zendesk no Supabase, em duas fases (roda na máquina do admin):
 *
 *   npm run casos -- fila-zendesk [--desde=AAAA-MM-DD] [--max-gb=120]
 *     UMA leitura no BigQuery (as views não têm partição: cobram a coluna inteira, qualquer que seja o
 *     filtro), com as colunas mínimas. Cada ticket é limpo e anonimizado AQUI, antes de ir para o disco:
 *     a fila (scripts/cases/saida/, fora do git) não guarda nomes, e-mails nem o texto bruto.
 *
 *   npm run casos -- carregar-zendesk [--limite=200]
 *     Lê a fila do mais recente para o mais antigo, extrai o caso com o agente do LYNN (com evidência
 *     conferida), aplica o filtro de relevância e grava em support_cases / support_case_signals /
 *     support_case_refs. Retomável: o que já foi processado (gravado ou descartado) não é refeito.
 *
 * Incremental: rode de novo a fila com --desde igual à data da última carga (marca d'água).
 */
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { createHash } from "node:crypto";
import { buildLynnContent, fetchTransport, LynnError, readLynnConfig, runLynnAgent } from "../../src/modules/assistant/lynn-core";
import { anonymizeTicketText, cleanSubject } from "../../src/modules/cases/clean";
import { EXTRACTION_SYSTEM, parseModelJson, renderTicket, toResolvedCase } from "../../src/modules/cases/extract";
import { prepareTicket, type PreparedTicket } from "../../src/modules/cases/prepare";
import { relevanceSkip } from "../../src/modules/cases/relevance";
import { ZENDESK_CASE_GROUPS, type ResolvedCase, type SourceTicket, type TicketComment } from "../../src/modules/cases/types";
import { getAdminClient } from "../ingest/lib/db";
import { zendeskTicketUrl } from "../../src/modules/cases/zendesk-link";
import { ProxyError, proxyChat, readProxyConfig } from "../../src/modules/assistant/lynn-proxy-core";
import { withBackoff } from "./compare-models";
import type { BigQuery } from "./bigquery";
import { ZENDESK_DATASET, zendeskAuthor } from "./zendesk";

const GB = 1024 ** 3;
/** Pausa entre tickets: o Proxy recusou (429) chamadas seguidas sem espera. */
const PAUSE_MS = 3500;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const quoted = (list: readonly string[]) => list.map((g) => `'${g.replace(/'/g, "\\'")}'`).join(", ");
const isoDate = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);

export const QUEUE_FILE = "zendesk-fila.jsonl";
export const DONE_FILE = "zendesk-processados.jsonl";

/** Linha da fila: o ticket já preparado (limpo e anonimizado), sem os nomes conhecidos. */
type QueueItem = { solvedAt: string | null; prepared: PreparedTicket };

type TicketRow = { ticket_id: string; ticket_subject: string | null; ticket_status: string; type: string | null; group_name: string; date_created: string; date_solved: string | null; organization_name: string | null; requester_name: string | null; submitter_name: string | null; assignee_name: string | null };
type CommentRow = { ticket_id: string; comment_id: string; created_at: string; public: boolean | string | null; author_user_role: string | null; plain_body: string | null };

export async function buildZendeskQueue(bq: BigQuery, out: string, since: string, maxGb = 120) {
  const from = isoDate(since);
  if (!from) throw new Error("--desde precisa ser AAAA-MM-DD.");
  const tickets = `
    select cast(ticket_id as string) ticket_id, ticket_subject, ticket_status, type, group_name,
      cast(date_created as string) date_created, cast(date_solved as string) date_solved,
      organization_name, requester_name, submitter_name, assignee_name
    from \`${ZENDESK_DATASET}.zendesk_gold_tickets\`
    where coalesce(mdmDeleted, false) = false
      and group_name in (${quoted(ZENDESK_CASE_GROUPS)})
      and ticket_status in ('solved', 'closed')
      and coalesce(fundido, 0) = 0
      and date_created >= datetime '${from}'
    qualify row_number() over (partition by ticket_id order by mdmCounterForEntity desc) = 1`;
  const comments = `
    select cast(c.ticket_id as string) ticket_id, c.comment_id, cast(c.created_at as string) created_at, c.public, c.author_user_role, c.plain_body
    from \`${ZENDESK_DATASET}.zendesk_gold_tickets_comments\` c
    where coalesce(c.mdmDeleted, false) = false
      and c.ticket_id in (select cast(ticket_id as int64) from (${tickets}))
    qualify row_number() over (partition by c.comment_id order by c.mdmCounterForEntity desc) = 1
    order by ticket_id, created_at`;
  const est = (await bq.estimate(tickets)) + (await bq.estimate(comments));
  console.log(`Leitura estimada: ${(est / GB).toFixed(1)} GB (teto ${maxGb} GB)`);
  if (est > maxGb * GB) throw new Error(`Passaria de ${maxGb} GB (use --max-gb).`);

  const rows = await bq.query<TicketRow>(tickets, { maxBytes: Math.ceil((est / 2) * 1.5) + 100 * 1024 ** 2 });
  const byId = new Map(rows.map((r) => [r.ticket_id, r]));
  console.log(`Tickets dos grupos desde ${from}: ${byId.size.toLocaleString("pt-BR")}`);

  fs.mkdirSync(out, { recursive: true });
  const file = path.join(out, QUEUE_FILE);
  const stream = fs.createWriteStream(file, { encoding: "utf8" });
  const skips = new Map<string, number>();
  let queued = 0;
  let current: { id: string; list: CommentRow[] } | null = null;
  const emit = (id: string, list: CommentRow[]) => {
    const row = byId.get(id);
    if (!row) return;
    const t: SourceTicket = {
      system: "zendesk",
      instance: null,
      id,
      subject: row.ticket_subject ?? "",
      status: row.ticket_status,
      type: row.type,
      group: row.group_name,
      tags: [],
      createdAt: row.date_created,
      solvedAt: row.date_solved,
      fluigVersion: null,
      jiraKeys: [],
      comments: list
        .filter((c) => c.plain_body?.trim())
        .map((c) => ({ id: c.comment_id, author: zendeskAuthor(c.author_user_role), public: c.public !== false && c.public !== "false", createdAt: c.created_at, body: c.plain_body! })),
      knownNames: [row.organization_name, row.requester_name, row.submitter_name, row.assignee_name].filter((x): x is string => Boolean(x?.trim())),
    };
    const { prepared, skip } = prepareTicket(t);
    if (!prepared) {
      skips.set(skip ?? "?", (skips.get(skip ?? "?") ?? 0) + 1);
      return;
    }
    // Nada que identifique o cliente vai para o disco: o assunto é anonimizado e os nomes saem.
    const ticket = { ...prepared.ticket, subject: anonymizeTicketText(cleanSubject(prepared.ticket.subject), t.knownNames), comments: [], knownNames: [] };
    const item: QueueItem = { solvedAt: row.date_solved, prepared: { ...prepared, ticket } };
    stream.write(`${JSON.stringify(item)}\n`);
    queued++;
  };
  const total = await bq.queryEach<CommentRow>(comments, { maxBytes: Math.ceil(est * 1.3) }, (page) => {
    for (const c of page) {
      if (current && current.id !== c.ticket_id) {
        emit(current.id, current.list);
        current = null;
      }
      current ??= { id: c.ticket_id, list: [] };
      current.list.push(c);
    }
  });
  if (current) emit((current as { id: string }).id, (current as { list: CommentRow[] }).list);
  await new Promise<void>((r) => stream.end(r));
  console.log(`Comentários lidos: ${total.toLocaleString("pt-BR")} · na fila: ${queued.toLocaleString("pt-BR")} · fora: ${[...skips].map(([k, v]) => `${v} ${k}`).join("; ") || "nenhum"}`);
  console.log(`Fila em ${file}`);
}

/** Id estável do caso (não reversível no banco; o número do ticket só fica em support_case_refs). */
const sourceHash = (id: string) => createHash("sha256").update(`zendesk:${id}`).digest("hex");

/** O Postgres recusa o caractere NUL (\u0000) em text/jsonb: sai antes de gravar. */
const withoutNul = <T>(v: T): T => JSON.parse(JSON.stringify(v), (_k, x) => (typeof x === "string" ? x.replaceAll("\u0000", "") : x));

async function saveCase(db: ReturnType<typeof getAdminClient>, raw: ResolvedCase) {
  const c = withoutNul(raw);
  const { data, error } = await db
    .from("support_cases")
    .upsert(
      {
        source_hash: sourceHash(c.source.id),
        kind: c.kind,
        title: c.title,
        problem: c.problem,
        cause: c.cause,
        resolution: c.resolution,
        answer: c.answer,
        fluig_version: c.fluigVersion,
        group_name: c.source.group,
        solved_at: c.source.solvedAt?.slice(0, 10) ?? null,
        confidence: c.confidence,
        notes: c.notes,
        origin: c.origin,
        fixed_in: c.fixedIn,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "source_hash" },
    )
    .select("id")
    .single();
  if (error || !data) throw new Error(`support_cases: ${error?.message ?? "sem id"}`);
  const caseId = data.id as string;
  const seen = new Set<string>();
  const signals = c.signals.filter((s) => s.norm && !seen.has(s.norm) && seen.add(s.norm)).map((s) => ({ case_id: caseId, level: s.level, norm: s.norm.slice(0, 2000), message: s.message.slice(0, 2000) }));
  await db.from("support_case_signals").delete().eq("case_id", caseId);
  if (signals.length) {
    const r = await db.from("support_case_signals").insert(signals);
    if (r.error) throw new Error(`support_case_signals: ${r.error.message}`);
  }
  const ref = await db.from("support_case_refs").upsert({ case_id: caseId, system: "zendesk", instance: null, external_id: c.source.id, url: zendeskTicketUrl(c.source.id, c.source.createdAt), jira_keys: c.source.jiraKeys }, { onConflict: "case_id" });
  if (ref.error) throw new Error(`support_case_refs: ${ref.error.message}`);
}

/**
 * Fila "util": só tickets com linha de log/stack trace (ligam o caso ao erro do server.log) ou
 * classificados como dúvida pela regra (orientação). Erros descritos sem log e indefinidos ficam para
 * depois. "todos": a fila inteira.
 */
export type QueueFilter = "util" | "todos";
const inFilter = (p: PreparedTicket, filter: QueueFilter) => filter === "todos" || p.signals.length > 0 || p.rule.kind === "duvida";

/**
 * Extração: com `model`, pelo Proxy do LYNN (chave de modelos própria, com teto de gasto, separada
 * do agente usado em produção); sem `model`, pelo agente do LYNN (o mesmo das telas: evite em lote).
 */
export async function loadZendeskCases(out: string, limit: number, opts: { model?: string; filter?: QueueFilter; retryErrors?: boolean } = {}) {
  const filter = opts.filter ?? "util";
  const queueFile = path.join(out, QUEUE_FILE);
  if (!fs.existsSync(queueFile)) throw new Error(`Fila não encontrada: rode "npm run casos -- fila-zendesk" antes.`);
  const doneFile = path.join(out, DONE_FILE);
  const done = new Set<string>();
  // Vale o último registro de cada ticket. Com retryErrors, o que terminou em "erro" (resposta malformada
  // da IA) volta para a fila.
  const last = new Map<string, string>();
  if (fs.existsSync(doneFile)) for (const l of fs.readFileSync(doneFile, "utf8").split("\n")) if (l.trim()) { const r = JSON.parse(l) as { id: string; status: string }; last.set(r.id, r.status); }
  for (const [id, status] of last) if (!(opts.retryErrors && status === "erro")) done.add(id);

  const items: QueueItem[] = [];
  const rl = readline.createInterface({ input: fs.createReadStream(queueFile, "utf8"), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.trim()) continue;
    const item = JSON.parse(line) as QueueItem;
    const p = item.prepared;
    p.ticket.subject = anonymizeTicketText(cleanSubject(p.ticket.subject));
    p.comments = p.comments.map((c) => ({ ...c, body: anonymizeTicketText(c.body) }));
    p.signals = p.signals.map((s) => ({ ...s, message: anonymizeTicketText(s.message) }));
    items.push(item);
  }
  // Do mais recente para o mais antigo (o que mais se parece com o Fluig de hoje primeiro).
  items.sort((a, b) => (b.solvedAt ?? "").localeCompare(a.solvedAt ?? ""));
  const pending = items.filter((i) => !done.has(i.prepared.ticket.id) && inFilter(i.prepared, filter));
  console.log(`Fila: ${items.length.toLocaleString("pt-BR")} · já processados: ${done.size.toLocaleString("pt-BR")} · filtro ${filter}: ${pending.length.toLocaleString("pt-BR")} pendentes · nesta rodada: ${Math.min(limit, pending.length)} · extração: ${opts.model ? `Proxy ${opts.model}` : "agente do LYNN"}`);

  const cfg = readLynnConfig();
  const proxy = readProxyConfig();
  if (opts.model && !proxy.ok) throw new Error(proxy.error);
  if (!opts.model && !cfg.ok) throw new Error(cfg.error);
  const extract = async (content: string): Promise<{ text: string; traceId: string | null }> => {
    if (opts.model && proxy.ok) {
      const r = await withBackoff(() =>
        proxyChat(proxy.config, fetchTransport, {
          model: opts.model!,
          messages: [{ role: "system", content: EXTRACTION_SYSTEM }, { role: "user", content }],
          temperature: 0,
          json: true,
          metadata: { app: "fluig-hubble", task: "extracao-casos-zendesk" },
        }),
      );
      return { text: r.text, traceId: null };
    }
    if (!cfg.ok) throw new Error(cfg.error);
    return runWithRetry(() => runLynnAgent(cfg.config, fetchTransport, { content: buildLynnContent({ system: EXTRACTION_SYSTEM, turns: [{ role: "user", content }] }), timeoutMs: 120_000 }));
  };
  const db = getAdminClient();
  const log = fs.createWriteStream(doneFile, { flags: "a", encoding: "utf8" });
  const tally = { gravados: 0, fora: 0, erros: 0 };
  for (const item of pending.slice(0, limit)) {
    const p = item.prepared;
    let result: { id: string; at: string; status: "gravado" | "fora" | "erro"; motivo?: string; confianca?: number; trace?: string | null; modelo?: string };
    try {
      const { text, traceId } = await extract(renderTicket(p.ticket, p.comments));
      const r = toResolvedCase(parseModelJson(text), p.ticket, p.comments, p.signals, p.rule.kind);
      const why = r.case ? relevanceSkip(r.case) : (r.skip ?? r.errors.join("; "));
      if (r.case && !why) {
        await saveCase(db, r.case);
        tally.gravados++;
        result = { id: p.ticket.id, at: new Date().toISOString(), status: "gravado", confianca: r.case.confidence, trace: traceId };
      } else {
        tally.fora++;
        result = { id: p.ticket.id, at: new Date().toISOString(), status: r.errors.length && !r.case ? "erro" : "fora", motivo: why ?? "?", trace: traceId };
      }
    } catch (e) {
      // Só o teto de gasto para a carga ("rate limit exceeded" é limite momentâneo: conta como erro e segue).
      const budget = /budget|teto de gasto|max_budget/i;
      if ((e instanceof LynnError && e.kind === "rate-limit" && budget.test(e.message)) || (e instanceof ProxyError && !e.retryable && budget.test(e.message))) {
        console.log(`Teto de gasto atingido: parando (o que já foi feito está salvo). Resposta: ${(e as Error).message.slice(0, 300)}`);
        break;
      }
      tally.erros++;
      // Erro de rede/IA não entra em "processados": tenta de novo na próxima rodada.
      console.log(`  ${p.ticket.id} · erro: ${(e as Error).message.slice(0, 160)}`);
      await sleep(PAUSE_MS);
      continue;
    }
    log.write(`${JSON.stringify({ ...result, modelo: opts.model ?? "agente" })}\n`);
    console.log(`  ${result.id} · ${result.status}${result.motivo ? ` · ${result.motivo.slice(0, 120)}` : ""}${result.confianca !== undefined ? ` · ${result.confianca}` : ""}`);
    await sleep(PAUSE_MS);
  }
  await new Promise<void>((r) => log.end(r));
  console.log(`\nGravados: ${tally.gravados} · fora: ${tally.fora} · erros (tentar de novo): ${tally.erros}`);
}

/** Uma nova tentativa em limite de uso (aguarda) ou falha temporária. */
async function runWithRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof LynnError && (e.kind === "unavailable" || e.kind === "timeout" || (e.kind === "rate-limit" && !/budget/i.test(e.message)))) {
      await sleep(30_000);
      return fn();
    }
    throw e;
  }
}
