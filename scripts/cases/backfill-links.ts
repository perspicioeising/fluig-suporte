/**
 * Preenche o link do Zendesk nos casos já gravados (support_case_refs.url), pela data de criação do
 * ticket guardada na fila local. Ticket anterior à migração fica sem link.
 *   npm run casos -- links-zendesk
 */
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import type { PreparedTicket } from "../../src/modules/cases/prepare";
import { zendeskTicketUrl } from "../../src/modules/cases/zendesk-link";
import { getAdminClient } from "../ingest/lib/db";
import { QUEUE_FILE } from "./zendesk-load";

export async function backfillZendeskLinks(out: string) {
  const created = new Map<string, string>();
  const rl = readline.createInterface({ input: fs.createReadStream(path.join(out, QUEUE_FILE), "utf8"), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.trim()) continue;
    const t = (JSON.parse(line) as { prepared: PreparedTicket }).prepared.ticket;
    created.set(t.id, t.createdAt);
  }
  const db = getAdminClient();
  let linked = 0;
  let without = 0;
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("support_case_refs").select("case_id, external_id, url").eq("system", "zendesk").order("case_id").range(from, from + 999);
    if (error) throw new Error(error.message);
    for (const r of data ?? []) {
      const url = zendeskTicketUrl(r.external_id, created.get(r.external_id));
      if (url === r.url) {
        if (url) linked++;
        else without++;
        continue;
      }
      const u = await db.from("support_case_refs").update({ url }).eq("case_id", r.case_id);
      if (u.error) throw new Error(u.error.message);
      if (url) linked++;
      else without++;
    }
    if (!data || data.length < 1000) break;
  }
  console.log(`Com link: ${linked} · sem link (anterior à migração ou fora da fila): ${without}`);
}
