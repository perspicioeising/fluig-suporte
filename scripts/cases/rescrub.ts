/**
 * Reaplica a anonimização atual aos casos já gravados (título, campos e trechos de evidência, e as
 * mensagens de log dos sinais). Usar depois de reforçar as regras de clean.ts.
 *   npm run casos -- reanonimizar
 */
import { anonymizeTicketText } from "../../src/modules/cases/clean";
import type { Grounded } from "../../src/modules/cases/types";
import { getAdminClient } from "../ingest/lib/db";

const anonG = (g: Grounded | null) => (g ? { ...g, value: anonymizeTicketText(g.value), evidence: anonymizeTicketText(g.evidence) } : null);

export async function rescrubCases() {
  const db = getAdminClient();
  let changed = 0;
  let total = 0;
  for (let from = 0; ; from += 500) {
    const { data, error } = await db.from("support_cases").select("id, title, problem, cause, resolution, answer").order("id").range(from, from + 499);
    if (error) throw new Error(error.message);
    for (const r of data ?? []) {
      total++;
      const next = { title: anonymizeTicketText(r.title), problem: anonG(r.problem), cause: anonG(r.cause), resolution: anonG(r.resolution), answer: anonG(r.answer) };
      if (JSON.stringify(next) === JSON.stringify({ title: r.title, problem: r.problem, cause: r.cause, resolution: r.resolution, answer: r.answer })) continue;
      const u = await db.from("support_cases").update({ ...next, updated_at: new Date().toISOString() }).eq("id", r.id);
      if (u.error) throw new Error(u.error.message);
      changed++;
    }
    if (!data || data.length < 500) break;
  }
  let sig = 0;
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("support_case_signals").select("case_id, norm, message").order("case_id").range(from, from + 999);
    if (error) throw new Error(error.message);
    for (const s of data ?? []) {
      const m = anonymizeTicketText(s.message);
      if (m === s.message) continue;
      const u = await db.from("support_case_signals").update({ message: m }).eq("case_id", s.case_id).eq("norm", s.norm);
      if (u.error) throw new Error(u.error.message);
      sig++;
    }
    if (!data || data.length < 1000) break;
  }
  console.log(`Casos: ${total} · com texto alterado: ${changed} · sinais alterados: ${sig}`);
}
