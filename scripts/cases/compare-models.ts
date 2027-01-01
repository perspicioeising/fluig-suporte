/**
 * Compara a extração de casos entre o agente do LYNN (já processado na carga) e modelos do Proxy,
 * nos MESMOS tickets da fila: aceitação, citações confirmadas, confiança, tempo e custo.
 *   npm run casos -- comparar-modelos --modelos=gpt-4.1-mini,gpt-4.1-nano --n=20
 * Nada é gravado no banco; o relatório vai para scripts/cases/saida/comparacao-modelos.md.
 */
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fetchTransport } from "../../src/modules/assistant/lynn-core";
import { ProxyError, proxyChat, readProxyConfig } from "../../src/modules/assistant/lynn-proxy-core";
import { EXTRACTION_SYSTEM, parseModelJson, renderTicket, toResolvedCase } from "../../src/modules/cases/extract";
import type { PreparedTicket } from "../../src/modules/cases/prepare";
import { relevanceSkip } from "../../src/modules/cases/relevance";
import { DONE_FILE, QUEUE_FILE } from "./zendesk-load";

/** US$ por token (entrada, saída), da página "Modelos Disponíveis" da documentação do LYNN. */
export const PRICES: Record<string, [number, number]> = {
  "gpt-4.1": [0.000002, 0.000008],
  "gpt-4.1-mini": [0.0000004, 0.0000016],
  "gpt-4.1-nano": [0.0000001, 0.0000004],
  "gpt-4o-mini": [0.00000015, 0.0000006],
  "gpt-4o": [0.0000025, 0.00001],
};

const PAUSE_MS = 3000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Limite de uso (429) ou falha temporária: espera crescente, até 4 tentativas. */
export async function withBackoff<T>(fn: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (!(e instanceof ProxyError) || !e.retryable || i >= 3) throw e;
      await sleep(15_000 * 2 ** i);
    }
  }
}

type Outcome = { status: "gravado" | "fora" | "erro"; motivo?: string; confianca?: number; descartes: number; ms: number; usd: number };

export async function compareModels(out: string, models: string[], n: number) {
  const cfg = readProxyConfig();
  if (!cfg.ok) throw new Error(cfg.error);
  const done = new Map<string, { status: string; motivo?: string; confianca?: number }>();
  for (const l of fs.readFileSync(path.join(out, DONE_FILE), "utf8").split("\n")) if (l.trim()) { const d = JSON.parse(l); done.set(d.id, d); }
  const items: PreparedTicket[] = [];
  const rl = readline.createInterface({ input: fs.createReadStream(path.join(out, QUEUE_FILE), "utf8"), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.trim()) continue;
    const p = (JSON.parse(line) as { prepared: PreparedTicket }).prepared;
    if (done.has(p.ticket.id)) items.push(p);
  }
  // Metade aceita pelo agente, metade recusada (quando houver), para medir os dois lados.
  const accepted = items.filter((p) => done.get(p.ticket.id)!.status === "gravado");
  const refused = items.filter((p) => done.get(p.ticket.id)!.status !== "gravado");
  const pick = [...accepted.slice(0, Math.ceil(n / 2)), ...refused].slice(0, n);
  console.log(`Tickets: ${pick.length} (${accepted.length} aceitos e ${refused.length} recusados pelo agente até agora)`);

  const rows: { id: string; agent: string; byModel: Record<string, Outcome> }[] = [];
  for (const p of pick) {
    const a = done.get(p.ticket.id)!;
    const row = { id: p.ticket.id, agent: `${a.status}${a.confianca !== undefined ? ` ${a.confianca}` : ""}${a.motivo ? ` (${a.motivo.slice(0, 60)})` : ""}`, byModel: {} as Record<string, Outcome> };
    for (const model of models) {
      const t0 = Date.now();
      try {
        const r = await withBackoff(() => proxyChat(cfg.config, fetchTransport, {
          model,
          messages: [{ role: "system", content: EXTRACTION_SYSTEM }, { role: "user", content: renderTicket(p.ticket, p.comments) }],
          temperature: 0,
          json: true,
          maxTokens: 2000,
          metadata: { app: "fluig-hubble", task: "extracao-casos-comparacao" },
        }));
        const [pi, po] = PRICES[model] ?? [0, 0];
        const x = toResolvedCase(parseModelJson(r.text), p.ticket, p.comments, p.signals, p.rule.kind);
        const why = x.case ? relevanceSkip(x.case) : (x.skip ?? x.errors.join("; "));
        const descartes = (x.case?.notes ?? [x.skip ?? ""]).filter((s) => /descartado/.test(s)).length;
        row.byModel[model] = { status: x.case && !why ? "gravado" : x.errors.length && !x.case ? "erro" : "fora", motivo: why ?? undefined, confianca: x.case?.confidence, descartes, ms: Date.now() - t0, usd: r.usage.promptTokens * pi + r.usage.completionTokens * po };
      } catch (e) {
        row.byModel[model] = { status: "erro", motivo: (e as Error).message.slice(0, 120), descartes: 0, ms: Date.now() - t0, usd: 0 };
      }
      await sleep(PAUSE_MS);
      const o = row.byModel[model];
      console.log(`  ${p.ticket.id} · ${model} · ${o.status}${o.confianca !== undefined ? ` ${o.confianca}` : ""} · ${(o.ms / 1000).toFixed(1)} s`);
    }
    rows.push(row);
  }

  const summary = models.map((m) => {
    const os = rows.map((r) => r.byModel[m]);
    const agree = rows.filter((r) => (r.byModel[m].status === "gravado") === r.agent.startsWith("gravado")).length;
    const usd = os.reduce((s, o) => s + o.usd, 0);
    return `| ${m} | ${os.filter((o) => o.status === "gravado").length}/${os.length} | ${agree}/${rows.length} | ${os.reduce((s, o) => s + o.descartes, 0)} | ${os.filter((o) => o.status === "erro").length} | ${(os.reduce((s, o) => s + o.ms, 0) / os.length / 1000).toFixed(1)} s | US$ ${(usd / os.length).toFixed(5)} | US$ ${((usd / os.length) * 26_193).toFixed(0)} |`;
  });
  const md = [
    `# Comparação de modelos na extração de casos (${rows.length} tickets)`,
    "",
    "| Modelo | Aceitos | Concorda com o agente | Citações descartadas | Erros | Tempo médio | Custo/ticket | Custo da fila (26.193) |",
    "|---|---|---|---|---|---|---|---|",
    `| agente atual | ${rows.filter((r) => r.agent.startsWith("gravado")).length}/${rows.length} | — | — | — | ~35 s | — | — |`,
    ...summary,
    "",
    "## Por ticket",
    "",
    `| Ticket | Agente | ${models.join(" | ")} |`,
    `|---|---|${models.map(() => "---").join("|")}|`,
    ...rows.map((r) => `| ${r.id} | ${r.agent} | ${models.map((m) => { const o = r.byModel[m]; return `${o.status}${o.confianca !== undefined ? ` ${o.confianca}` : ""}${o.motivo && o.status !== "gravado" ? ` (${o.motivo.slice(0, 50)})` : ""}`; }).join(" | ")} |`),
  ].join("\n");
  fs.writeFileSync(path.join(out, "comparacao-modelos.md"), `${md}\n`);
  console.log(`\nRelatório em ${path.join(out, "comparacao-modelos.md")}`);
}
