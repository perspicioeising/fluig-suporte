/**
 * Amostra de tickets resolvidos do Zendesk (grupos do Fluig, desde 2020) para revisão, processada com o
 * pipeline completo (limpeza, anonimização, extração pela IA verificada) e salva SÓ localmente
 * (scripts/cases/saida/, fora do git). Nada é gravado no banco do Fluig Hubble.
 *
 * Custo: as views do Zendesk não têm partição, então o BigQuery cobra a coluna inteira, qualquer que
 * seja o filtro. Por isso a consulta lê só as colunas necessárias:
 *   - a descrição do ticket não é lida (no Zendesk ela é o primeiro comentário);
 *   - tags, campos personalizados e nome/e-mail do autor do comentário ficam de fora (50, 119 e 14 GB).
 * Cada etapa é estimada antes (dryRun) e para se passar do teto (--max-gb, padrão 120 no total).
 */
import fs from "node:fs";
import path from "node:path";
import { buildLynnContent, fetchTransport, readLynnConfig, runLynnAgent } from "../../src/modules/assistant/lynn-core";
import { EXTRACTION_SYSTEM, parseModelJson, renderTicket, toResolvedCase } from "../../src/modules/cases/extract";
import { prepareTicket } from "../../src/modules/cases/prepare";
import { ZENDESK_CASE_GROUPS, ZENDESK_SINCE, type ResolvedCase, type SourceTicket, type TicketComment } from "../../src/modules/cases/types";
import type { BigQuery } from "./bigquery";

export const ZENDESK_DATASET = "shd_totvs_monitoriaqa_base_de_dados_do_zendesk";
const PAUSE_MS = 3500;
const GB = 1024 ** 3;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type TicketRow = {
  ticket_id: string;
  ticket_subject: string | null;
  ticket_status: string;
  type: string | null;
  group_name: string;
  date_created: string;
  date_solved: string | null;
  organization_name: string | null;
  requester_name: string | null;
  submitter_name: string | null;
  assignee_name: string | null;
};
type CommentRow = { ticket_id: string; comment_id: string; created_at: string; public: boolean | null; author_user_role: string | null; plain_body: string | null };

/** Papel do autor no Zendesk → quem escreveu, para o pipeline (a resposta da equipe é o que resolve). */
export function zendeskAuthor(role: string | null | undefined): TicketComment["author"] {
  const r = (role ?? "").toLowerCase();
  if (r === "agent" || r === "admin") return "agente";
  if (r === "end-user" || r === "end_user" || r === "enduser") return "cliente";
  return "desconhecido";
}

const quoted = (list: readonly string[]) => list.map((g) => `'${g.replace(/'/g, "\\'")}'`).join(", ");

export async function sampleZendesk(bq: BigQuery, out: string, n: number, maxGb = 120) {
  let spent = 0;
  const guard = async (label: string, sql: string) => {
    const bytes = await bq.estimate(sql);
    console.log(`${label}: lê ${(bytes / GB).toFixed(1)} GB`);
    if (spent + bytes > maxGb * GB) throw new Error(`Parado antes de "${label}": passaria de ${maxGb} GB no total (use --max-gb).`);
    spent += bytes;
    return Math.ceil(bytes * 1.2) + 50 * 1024 ** 2;
  };

  // Um ticket por id (a versão mais recente), resolvido, dos grupos escolhidos, sem fundidos.
  // A amostra é espalhada pelos grupos e anos (farm_fingerprint: estável entre execuções).
  const ticketsSql = `
    select cast(ticket_id as string) ticket_id, ticket_subject, ticket_status, type, group_name,
      cast(date_created as string) date_created, cast(date_solved as string) date_solved,
      organization_name, requester_name, submitter_name, assignee_name
    from (
      select * from \`${ZENDESK_DATASET}.zendesk_gold_tickets\`
      where coalesce(mdmDeleted, false) = false
        and group_name in (${quoted(ZENDESK_CASE_GROUPS)})
        and ticket_status in ('solved', 'closed')
        and coalesce(fundido, 0) = 0
        and date_created >= datetime '${ZENDESK_SINCE}'
      qualify row_number() over (partition by ticket_id order by mdmCounterForEntity desc) = 1
    )
    qualify row_number() over (partition by group_name order by farm_fingerprint(cast(ticket_id as string))) <= ${Math.max(3, Math.ceil((n * 2) / ZENDESK_CASE_GROUPS.length))}`;
  const tickets = await bq.query<TicketRow>(ticketsSql, { maxBytes: await guard("Tickets", ticketsSql) });
  if (tickets.length === 0) throw new Error("Nenhum ticket encontrado com os filtros.");
  const ids = tickets.map((t) => t.ticket_id).filter((id) => /^\d+$/.test(id));

  const commentsSql = `
    select cast(ticket_id as string) ticket_id, comment_id, cast(created_at as string) created_at, public, author_user_role, plain_body
    from \`${ZENDESK_DATASET}.zendesk_gold_tickets_comments\`
    where coalesce(mdmDeleted, false) = false and ticket_id in (${ids.join(", ")})
    qualify row_number() over (partition by comment_id order by mdmCounterForEntity desc) = 1`;
  const comments = await bq.query<CommentRow>(commentsSql, { maxBytes: await guard("Comentários", commentsSql) });
  console.log(`Candidatos: ${tickets.length} tickets · ${comments.length} comentários · ${(spent / GB).toFixed(1)} GB lidos`);

  const cfg = readLynnConfig();
  if (!cfg.ok) throw new Error(cfg.error);
  const results: { key: string; group: string; skip?: string; errors?: string[]; case?: ResolvedCase }[] = [];
  // Alterna os grupos até completar n casos processados pela IA.
  const byGroup = new Map<string, TicketRow[]>();
  for (const t of tickets) byGroup.set(t.group_name, [...(byGroup.get(t.group_name) ?? []), t]);
  const order: TicketRow[] = [];
  for (let i = 0; order.length < tickets.length; i++) for (const list of byGroup.values()) if (list[i]) order.push(list[i]);

  /** Grava a amostra até aqui (chamada a cada ticket: uma interrupção não perde o que já foi feito). */
  const save = () => {
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, "amostra-zendesk.json"), JSON.stringify({ at: new Date().toISOString(), gbRead: +(spent / GB).toFixed(1), results }, null, 2));
    const g = (label: string, x: { value: string; evidence: string } | null | undefined) => (x ? `- **${label}:** ${x.value}\n  > ${x.evidence}` : `- **${label}:** —`);
    const md = results.map((r) => {
      const k = r.case;
      if (!k) return `## ${r.key} · ${r.group}\nFicou de fora: ${r.skip ?? r.errors?.join("; ")}\n`;
      return [
        `## ${r.key} · ${r.group} · confiança ${k.confidence}`,
        `**${k.title}** · tipo ${k.kind} · escopo ${k.scope} · versão ${k.fluigVersion ?? "—"}`,
        g("Problema", k.problem),
        g("Causa", k.cause),
        g("Solução", k.resolution),
        k.answer ? g("Resposta", k.answer) : "",
        k.signals.length ? `- **Log:** ${k.signals.map((s) => `\`${s.message.slice(0, 140)}\``).join(" · ")}` : "",
        k.notes.length ? `- _Notas:_ ${k.notes.join("; ")}` : "",
      ]
        .filter(Boolean)
        .join("\n");
    });
    const ok = results.filter((r) => r.case).length;
    fs.writeFileSync(path.join(out, "amostra-zendesk.md"), `# Amostra Zendesk (${ok} casos de ${results.length} tickets lidos · ${(spent / GB).toFixed(1)} GB)\n\n${md.join("\n\n")}\n`);
  };

  let processed = 0;
  for (const row of order) {
    if (processed >= n) break;
    const cs: TicketComment[] = comments
      .filter((c) => c.ticket_id === row.ticket_id && c.plain_body?.trim())
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((c) => ({ id: c.comment_id, author: zendeskAuthor(c.author_user_role), public: c.public !== false, createdAt: c.created_at, body: c.plain_body! }));
    const t: SourceTicket = {
      system: "zendesk",
      instance: null,
      id: row.ticket_id,
      subject: row.ticket_subject ?? "",
      status: row.ticket_status,
      type: row.type,
      group: row.group_name,
      tags: [],
      createdAt: row.date_created,
      solvedAt: row.date_solved,
      fluigVersion: null,
      jiraKeys: [],
      comments: cs,
      knownNames: [row.organization_name, row.requester_name, row.submitter_name, row.assignee_name].filter((x): x is string => Boolean(x?.trim())),
    };
    const { prepared, skip } = prepareTicket(t);
    if (!prepared) {
      results.push({ key: row.ticket_id, group: row.group_name, skip: skip ?? "?" });
      save();
      continue;
    }
    processed++;
    try {
      const { text } = await runLynnAgent(cfg.config, fetchTransport, {
        content: buildLynnContent({ system: EXTRACTION_SYSTEM, turns: [{ role: "user", content: renderTicket(prepared.ticket, prepared.comments) }] }),
        timeoutMs: 120_000,
      });
      const r = toResolvedCase(parseModelJson(text), prepared.ticket, prepared.comments, prepared.signals, prepared.rule.kind);
      results.push({ key: row.ticket_id, group: row.group_name, skip: r.skip, errors: r.errors.length ? r.errors : undefined, case: r.case ?? undefined });
      console.log(`  ${row.ticket_id} · ${row.group_name} · ${r.skip ? `fora: ${r.skip}` : `confiança ${r.case?.confidence ?? "-"}`}${r.errors.length ? ` · ${r.errors[0]}` : ""}`);
    } catch (e) {
      results.push({ key: row.ticket_id, group: row.group_name, errors: [(e as Error).message] });
      console.log(`  ${row.ticket_id} · erro na IA: ${(e as Error).message}`);
    }
    save();
    await sleep(PAUSE_MS);
  }

  save();
  console.log(`\nAmostra em ${path.join(out, "amostra-zendesk.md")}`);
}
