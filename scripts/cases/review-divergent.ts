/**
 * Revisão lado a lado: para os tickets indicados, extrai o caso com o agente do LYNN e com um modelo
 * do Proxy e escreve, para cada um, o resumo do ticket (já anonimizado) e o que cada lado extraiu.
 *   npm run casos -- revisar --ids=1,2,3 [--modelo=gpt-4.1-mini]
 * Nada é gravado no banco; o arquivo vai para scripts/cases/saida/revisao-divergentes.md.
 */
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { buildLynnContent, fetchTransport, readLynnConfig, runLynnAgent } from "../../src/modules/assistant/lynn-core";
import { proxyChat, readProxyConfig } from "../../src/modules/assistant/lynn-proxy-core";
import { EXTRACTION_SYSTEM, parseModelJson, renderTicket, toResolvedCase, type ExtractionResult } from "../../src/modules/cases/extract";
import type { PreparedTicket } from "../../src/modules/cases/prepare";
import { relevanceSkip } from "../../src/modules/cases/relevance";
import { withBackoff } from "./compare-models";
import { QUEUE_FILE } from "./zendesk-load";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function describe(label: string, r: ExtractionResult | { error: string }): string {
  if ("error" in r) return `**${label}:** erro — ${r.error}`;
  const c = r.case;
  const why = c ? relevanceSkip(c) : (r.skip ?? r.errors.join("; "));
  if (!c) return `**${label}: FICA DE FORA** — ${why}`;
  const f = (name: string, x: { value: string; evidence: string } | null) => (x ? `- ${name}: ${x.value}\n  > ${x.evidence.replace(/\s+/g, " ").slice(0, 400)}` : `- ${name}: —`);
  return [
    `**${label}: ${why ? `FICA DE FORA (${why})` : "ENTRA"}** · ${c.kind} · utilidade ${c.usefulness ?? "—"} · escopo ${c.scope} · confiança ${c.confidence}`,
    `- Título: ${c.title}`,
    f("Problema", c.problem),
    f("Causa", c.cause),
    f("Solução", c.resolution),
    f("Resposta", c.answer),
    c.notes.length ? `- Notas: ${c.notes.join("; ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export async function reviewDivergent(out: string, ids: string[], model: string) {
  const agent = readLynnConfig();
  const proxy = readProxyConfig();
  if (!agent.ok) throw new Error(agent.error);
  if (!proxy.ok) throw new Error(proxy.error);
  const want = new Set(ids);
  const items = new Map<string, PreparedTicket>();
  const rl = readline.createInterface({ input: fs.createReadStream(path.join(out, QUEUE_FILE), "utf8"), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.trim()) continue;
    const p = (JSON.parse(line) as { prepared: PreparedTicket }).prepared;
    if (want.has(p.ticket.id)) items.set(p.ticket.id, p);
  }
  const sections: string[] = [];
  for (const id of ids) {
    const p = items.get(id);
    if (!p) {
      sections.push(`## Ticket ${id}\nNão está na fila.`);
      continue;
    }
    const content = renderTicket(p.ticket, p.comments);
    const run = async (fn: () => Promise<string>) => {
      try {
        return toResolvedCase(parseModelJson(await fn()), p.ticket, p.comments, p.signals, p.rule.kind);
      } catch (e) {
        return { error: (e as Error).message.slice(0, 200) };
      }
    };
    const byAgent = await run(async () => (await runLynnAgent(agent.config, fetchTransport, { content: buildLynnContent({ system: EXTRACTION_SYSTEM, turns: [{ role: "user", content }] }), timeoutMs: 120_000 })).text);
    const byModel = await run(async () =>
      (await withBackoff(() => proxyChat(proxy.config, fetchTransport, { model, messages: [{ role: "system", content: EXTRACTION_SYSTEM }, { role: "user", content }], temperature: 0, json: true }))).text,
    );
    // Resumo do ticket: o relato (1º comentário) e as 2 últimas respostas da equipe, já anonimizados.
    const first = p.comments[0];
    const lastAgent = p.comments.filter((c) => c.author === "agente").slice(-2);
    const excerpt = [first, ...lastAgent.filter((c) => c.id !== first?.id)]
      .filter(Boolean)
      .map((c) => `> **[${c.id}] ${c.author === "agente" ? "Equipe" : "Cliente"}${c.public ? "" : " (nota interna)"}:** ${c.body.replace(/\s+/g, " ").slice(0, 700)}`)
      .join("\n>\n");
    sections.push([`## Ticket ${id} · ${p.ticket.group ?? ""}`, `**Assunto:** ${p.ticket.subject}`, "", excerpt, "", describe("Agente atual", byAgent), "", describe(model, byModel), "", "**Sua avaliação:** ( ) agente certo  ( ) mini certo  ( ) os dois servem  ( ) nenhum deveria entrar"].join("\n"));
    console.log(`  ${id} ok`);
    await sleep(3000);
  }
  const file = path.join(out, "revisao-divergentes.md");
  fs.writeFileSync(file, `# Revisão dos tickets em que o agente e o ${model} discordaram\n\nTextos já anonimizados. Para cada ticket: o resumo do ticket e o que cada modelo extraiu. "ENTRA" = o caso iria para a base.\n\n${sections.join("\n\n---\n\n")}\n`);
  console.log(`\nRevisão em ${file}`);
}
