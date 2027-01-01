/**
 * Amostra para revisão humana: N casos gravados, sorteados, por squad (grupo do Zendesk).
 *   npm run casos -- amostra-squads [--por=5]
 * Gera scripts/cases/saida/amostra-por-squad.md (fora do git: tem o número do ticket e o link).
 * Só lê o banco; não altera nada.
 */
import fs from "node:fs";
import path from "node:path";
import { getAdminClient } from "../ingest/lib/db";
import { ZENDESK_CASE_GROUPS } from "../../src/modules/cases/types";

type Grounded = { value: string; evidence: string } | null;
type Row = {
  id: string;
  kind: string;
  title: string;
  problem: Grounded;
  cause: Grounded;
  resolution: Grounded;
  answer: Grounded;
  fluig_version: string | null;
  group_name: string | null;
  solved_at: string | null;
  confidence: number;
};

const shuffle = <T>(list: T[]) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const field = (label: string, g: Grounded) => (g?.value ? `- **${label}:** ${g.value}\n  - _evidência:_ "${g.evidence.replace(/\s+/g, " ").slice(0, 300)}"\n` : "");

export async function sampleBySquad(out: string, perGroup: number) {
  const db = getAdminClient();
  const rows: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from("support_cases")
      .select("id, kind, title, problem, cause, resolution, answer, fluig_version, group_name, solved_at, confidence")
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as Row[]));
    if (!data || data.length < 1000) break;
  }
  const byGroup = new Map<string, Row[]>();
  for (const r of rows) {
    const g = r.group_name ?? "(sem grupo)";
    byGroup.set(g, [...(byGroup.get(g) ?? []), r]);
  }
  const order = [...ZENDESK_CASE_GROUPS, ...[...byGroup.keys()].filter((g) => !(ZENDESK_CASE_GROUPS as readonly string[]).includes(g))];
  const picked = new Map(order.map((g) => [g, shuffle(byGroup.get(g) ?? []).slice(0, perGroup)]));
  const ids = [...picked.values()].flat().map((r) => r.id);
  const refs = new Map<string, { external_id: string; url: string | null }>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await db.from("support_case_refs").select("case_id, external_id, url").in("case_id", ids.slice(i, i + 200));
    if (error) throw new Error(error.message);
    for (const r of data ?? []) refs.set(r.case_id as string, { external_id: r.external_id as string, url: (r.url as string | null) ?? null });
  }

  let md = `# Amostra por squad (${perGroup} por grupo)\n\nGerada em ${new Date().toISOString().slice(0, 16).replace("T", " ")} · ${rows.length} casos gravados no total.\n\n`;
  md += `Para cada caso, confira no ticket: o problema e a solução estão certos? É do Fluig? Serve para outro cliente? Sobrou algum dado pessoal?\n\n`;
  md += `| Squad | Casos gravados | Na amostra |\n|---|---:|---:|\n`;
  for (const g of order) md += `| ${g} | ${byGroup.get(g)?.length ?? 0} | ${picked.get(g)?.length ?? 0} |\n`;
  for (const g of order) {
    const list = picked.get(g) ?? [];
    md += `\n## ${g}\n\n`;
    if (!list.length) md += `_Nenhum caso gravado neste grupo._\n`;
    list.forEach((r, i) => {
      const ref = refs.get(r.id);
      const ticket = ref ? (ref.url ? `[${ref.external_id}](${ref.url})` : `${ref.external_id} (sem link: anterior à migração)`) : "?";
      md += `### ${i + 1}. ${r.title}\n\n- **Ticket:** ${ticket} · **tipo:** ${r.kind} · **confiança:** ${r.confidence} · **versão:** ${r.fluig_version ?? "—"} · **resolvido em:** ${r.solved_at ?? "—"}\n`;
      md += field("Problema", r.problem) + field("Causa", r.cause) + field("Solução", r.resolution) + field("Resposta", r.answer);
      md += `- **Revisão:** ☐ correto ☐ corrigir ☐ excluir · observação:\n\n`;
    });
  }
  fs.mkdirSync(out, { recursive: true });
  const file = path.join(out, "amostra-por-squad.md");
  fs.writeFileSync(file, md);
  console.log(`Casos gravados: ${rows.length}`);
  for (const g of order) console.log(`  ${String(byGroup.get(g)?.length ?? 0).padStart(5)}  ${g}`);
  console.log(`Amostra em ${file}`);
}
