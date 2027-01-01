/**
 * Amostra para revisão: N issues de Apoio e N de Manutenção (concluídas, últimos 2 anos), lidas do
 * BigQuery, processadas com o pipeline completo (limpeza, anonimização, extração pela IA verificada) e
 * salvas SÓ localmente (scripts/cases/saida/, fora do git). Nada é gravado no banco do Fluig Hubble.
 */
import fs from "node:fs";
import path from "node:path";
import { buildLynnContent, fetchTransport, readLynnConfig, runLynnAgent } from "../../src/modules/assistant/lynn-core";
import { EXTRACTION_SYSTEM, parseModelJson, renderTicket, toResolvedCase } from "../../src/modules/cases/extract";
import { jiraExtra, jiraKind, jiraScopeSkip, jiraWikiToText, labeledDescription } from "../../src/modules/cases/jira";
import { CASE_GROUPS } from "../../src/modules/cases/types";
import { prepareTicket } from "../../src/modules/cases/prepare";
import type { ResolvedCase, SourceTicket, TicketComment } from "../../src/modules/cases/types";
import type { BigQuery } from "./bigquery";

const PAUSE_MS = 3500;
const KEY = /^[A-Z][A-Z0-9_]+-\d+$/;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Candidatas por tipo antes do filtro de escopo (o custo de leitura não muda com o número de linhas). */
const POOL = 80;

type IssueRow = {
  issue_key: string;
  project_key: string;
  type_name: string;
  status_name: string;
  summary: string;
  description: string | null;
  created: string;
  resolutiondate: string | null;
  affected_version: string | null;
  fix_version: string | null;
  components: string | null;
  labels: string | null;
  assignee: string | null;
  reporter: string | null;
  creator: string | null;
  grp: string;
};
type CommentRow = { issue_key: string; created: string; author: string | null; body: string | null };
type FieldRow = { issue_key: string; cfname: string; stringvalue: string | null; textvalue: string | null; numbervalue: string | null };

const list = (v: string | null) => {
  if (!v) return [];
  try {
    const j = JSON.parse(v);
    if (Array.isArray(j)) return j.map(String).filter(Boolean);
  } catch {
    /* texto simples */
  }
  return v.split(/[,;]/).map((s) => s.trim()).filter(Boolean);
};

export async function sample(bq: BigQuery, jira: string, out: string, perType: number) {
  const issuesSql = `
    select issue_key, project_key, type_name, status_name, summary, description, cast(created as string) created,
      cast(resolutiondate as string) resolutiondate, affected_version, fix_version, components, labels, assignee, reporter, creator, grp
    from (
      select *, case when starts_with(type_name, 'Apoio') then 'apoio' else 'manutencao' end grp
      from \`${jira}.jira_gold_issues\`
      where coalesce(mdmDeleted, false) = false
        and type_name in ('Apoio', 'Apoio - Cliente', 'Manutenção')
        and statuscategory = 'Done'
        and created >= datetime_sub(current_datetime(), interval 730 day)
        and length(coalesce(description, '')) >= 200
        and (lower(project_name) like '%fluig%' or lower(project_key) like '%fluig%')
      qualify row_number() over (partition by issue_key order by mdmCounterForEntity desc) = 1
    )
    qualify row_number() over (partition by grp order by farm_fingerprint(issue_key)) <= ${POOL}`;
  const est = await bq.estimate(issuesSql);
  console.log(`Issues: lê ${(est / 1024 ** 3).toFixed(2)} GB`);
  const pool = await bq.query<IssueRow>(issuesSql, { maxBytes: Math.ceil(est * 1.2) });
  const poolKeys = pool.map((i) => i.issue_key).filter((k) => KEY.test(k));
  if (poolKeys.length === 0) throw new Error("Nenhuma issue encontrada com os filtros.");
  const inPool = poolKeys.map((k) => `'${k}'`).join(", ");
  const fieldsSql = `select issue_key, cfname, stringvalue, textvalue, cast(numbervalue as string) numbervalue from \`${jira}.jira_gold_customfields_full\`
    where coalesce(mdmDeleted, false) = false and issue_key in (${inPool})`;
  const fe = await bq.estimate(fieldsSql);
  const fields = await bq.query<FieldRow>(fieldsSql, { maxBytes: Math.ceil(fe * 1.2) });
  const fieldText = (f: FieldRow) => f.stringvalue ?? f.textvalue ?? f.numbervalue ?? "";
  const extraOf = (key: string) => jiraExtra(fields.filter((f) => f.issue_key === key).map((f) => ({ name: f.cfname, value: fieldText(f) })));
  // Escopo: casos originados de cliente dos grupos do Fluig (ver jiraScopeSkip); 10 de cada tipo.
  const skipped = new Map<string, number>();
  const issues: IssueRow[] = [];
  for (const grp of ["apoio", "manutencao"]) {
    for (const i of pool.filter((x) => x.grp === grp)) {
      const why = jiraScopeSkip(grp, extraOf(i.issue_key), list(i.fix_version), CASE_GROUPS, i.project_key);
      if (why) skipped.set(why.replace(/\(.*\)/, "(…)"), (skipped.get(why.replace(/\(.*\)/, "(…)")) ?? 0) + 1);
      else if (issues.filter((x) => x.grp === grp).length < perType) issues.push(i);
    }
  }
  console.log(`Candidatas: ${pool.length} · no escopo: ${issues.length} · fora: ${[...skipped].map(([k, v]) => `${v} ${k}`).join("; ")}`);
  const inList = issues.map((i) => `'${i.issue_key}'`).join(", ");
  const commentsSql = `select issue_key, cast(created as string) created, author, body from \`${jira}.jira_gold_comments\`
    where coalesce(mdmDeleted, false) = false and issue_key in (${inList})
    qualify row_number() over (partition by issue_comment_id order by mdmCounterForEntity desc) = 1`;
  const ce = await bq.estimate(commentsSql);
  console.log(`Leitura: campos ${(fe / 1024 ** 3).toFixed(2)} GB · comentários ${(ce / 1024 ** 3).toFixed(2)} GB`);
  const comments = await bq.query<CommentRow>(commentsSql, { maxBytes: Math.ceil(ce * 1.2) });

  // Nomes dos campos personalizados (sem valores): para achar o do ticket do Zendesk.
  const fieldNames = new Map<string, number>();
  for (const f of fields) fieldNames.set(f.cfname, (fieldNames.get(f.cfname) ?? 0) + 1);

  const cfg = readLynnConfig();
  if (!cfg.ok) throw new Error(cfg.error);
  const results: { key: string; type: string; skip?: string; errors?: string[]; case?: ResolvedCase; ticketText?: string }[] = [];
  for (const i of issues) {
    const extra = extraOf(i.issue_key);
    const knownNames = [i.assignee, i.reporter, i.creator, ...extra.names].filter((x): x is string => Boolean(x && x.trim()));
    const cs: TicketComment[] = [
      // Relato do cliente copiado do Zendesk, quando houver; depois a descrição da issue (modelo).
      ...(extra.originalDescription ? [{ id: "z0", author: "cliente" as const, public: true, source: "zendesk" as const, createdAt: i.created, body: `[Zendesk · relato do cliente] ${extra.originalDescription}` }] : []),
      { id: "d", author: "cliente", public: true, createdAt: i.created, body: labeledDescription(jiraWikiToText(i.description ?? "")) },
      ...comments
        .filter((c) => c.issue_key === i.issue_key && c.body)
        .sort((a, b) => a.created.localeCompare(b.created))
        .map((c, n) => ({ id: String(n + 1), author: "agente" as const, public: true, createdAt: c.created, body: jiraWikiToText(c.body!) })),
      // Última resposta do Zendesk (costuma ter o desfecho comunicado ao cliente).
      ...(extra.lastZendeskComment ? [{ id: "z9", author: "agente" as const, public: true, source: "zendesk" as const, createdAt: i.resolutiondate ?? i.created, body: `[Zendesk · última resposta] ${extra.lastZendeskComment}` }] : []),
    ];
    const t: SourceTicket = {
      system: "jira",
      instance: extra.instance,
      id: i.issue_key,
      subject: i.summary,
      status: i.status_name === "Done" ? "done" : "concluído",
      type: null,
      group: extra.group,
      tags: list(i.labels),
      createdAt: i.created,
      solvedAt: i.resolutiondate,
      fluigVersion: list(i.affected_version)[0] ?? null,
      jiraKeys: [],
      comments: cs,
      knownNames,
      jira: {
        kind: jiraKind(i.type_name),
        issueType: i.type_name,
        affectedVersions: list(i.affected_version),
        fixVersions: list(i.fix_version),
        components: list(i.components),
        zendeskIds: extra.zendeskIds,
        supportType: extra.supportType,
        solutionReason: extra.solutionReason,
      },
    };
    const { prepared, skip } = prepareTicket(t);
    if (!prepared) {
      results.push({ key: i.issue_key, type: i.type_name, skip: skip ?? "?" });
      continue;
    }
    const ticketText = renderTicket(prepared.ticket, prepared.comments);
    try {
      const { text } = await runLynnAgent(cfg.config, fetchTransport, {
        content: buildLynnContent({ system: EXTRACTION_SYSTEM, turns: [{ role: "user", content: ticketText }] }),
        timeoutMs: 120_000,
      });
      const r = toResolvedCase(parseModelJson(text), prepared.ticket, prepared.comments, prepared.signals, prepared.rule.kind);
      results.push({ key: i.issue_key, type: i.type_name, skip: r.skip, errors: r.errors.length ? r.errors : undefined, case: r.case ?? undefined, ticketText });
      console.log(`  ${i.issue_key} · ${i.type_name} · ${r.skip ? `fora: ${r.skip}` : `confiança ${r.case?.confidence ?? "-"}`}${r.errors.length ? ` · ${r.errors[0]}` : ""}`);
    } catch (e) {
      results.push({ key: i.issue_key, type: i.type_name, errors: [(e as Error).message] });
      console.log(`  ${i.issue_key} · erro na IA: ${(e as Error).message}`);
    }
    await sleep(PAUSE_MS);
  }

  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, "amostra-jira.json"), JSON.stringify({ at: new Date().toISOString(), fieldNames: [...fieldNames].sort((a, b) => b[1] - a[1]), results }, null, 2));
  const md = results.map((r) => {
    const k = r.case;
    const g = (label: string, x: { value: string; evidence: string } | null | undefined) => (x ? `- **${label}:** ${x.value}\n  > ${x.evidence}` : `- **${label}:** —`);
    if (!k) return `## ${r.key} · ${r.type}\nFicou de fora: ${r.skip ?? r.errors?.join("; ")}\n`;
    return [
      `## ${r.key} · ${r.type} · confiança ${k.confidence}`,
      `**${k.title}** · tipo ${k.kind} · escopo ${k.scope} · versão ${k.fluigVersion ?? "—"}${k.fixedIn.length ? ` · corrigido em ${k.fixedIn.join(", ")}` : ""} · grupo ${k.source.group ?? "—"}`,
      g("Problema", k.problem),
      g("Causa", k.cause),
      g("Solução", k.resolution),
      k.answer ? g("Resposta", k.answer) : "",
      k.signals.length ? `- **Log:** ${k.signals.map((s) => `\`${s.message.slice(0, 140)}\``).join(" · ")}` : "",
      k.notes.length ? `- _Notas:_ ${k.notes.join("; ")}` : "",
      k.source.zendeskIds?.length ? `- Zendesk: ${k.source.zendeskIds.join(", ")}` : "",
    ]
      .filter(Boolean)
      .join("\n");
  });
  fs.writeFileSync(path.join(out, "amostra-jira.md"), `# Amostra Jira (${results.length} issues)\n\n${md.join("\n\n")}\n`);
  console.log(`\nAmostra em ${path.join(out, "amostra-jira.md")}`);
}
