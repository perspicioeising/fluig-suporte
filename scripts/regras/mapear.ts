/**
 * Mapeia os erros SEM REGRA em logs reais, para priorizar novas regras de problema conhecido.
 *   npm run regras -- --dir=C:/caminho/dos/logs [--dir=...] [--saida=scripts/cases/saida/mapa-regras.md]
 * Lê os server.log (também .gz) das pastas, com o MESMO critério do app: regras conhecidas (com as
 * linhas "Caused by:") e artigos oficiais que citam a mensagem. Soma por padrão entre os logs e lista
 * os de mais volume e os que aparecem em mais logs. Mostra a cobertura de cada log (antes/depois de
 * uma regra nova, rode de novo). Só leitura: nada é gravado no banco. A saída fica fora do git (tem
 * trechos de logs de clientes).
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { createClient } from "@supabase/supabase-js";
import { ChunkedLogParser } from "../../src/modules/support/log-parser";
import { createLogAggregator, type ErrorGroup } from "../../src/modules/support/log-analysis";
import { groupText, isSlowMonitorLine, issueMatches, KNOWN_ISSUES } from "../../src/modules/support/known-issues";
import { buildCitationIndex, matchGroupsToCitations } from "../../src/modules/support/log-citations";

async function main() {

const args = process.argv.slice(2);
const dirs = args.filter((a) => a.startsWith("--dir=")).map((a) => a.slice(6));
const saida = args.find((a) => a.startsWith("--saida="))?.slice(8) ?? "scripts/cases/saida/mapa-regras.md";
if (dirs.length === 0) throw new Error("Informe ao menos uma pasta: --dir=C:/caminho/dos/logs");
/** server.log, *.log e .gz com mais de 1 MB, em qualquer subpasta (sem node_modules). */
function findLogs(dir: string, depth = 0, out: string[] = []): string[] {
  if (depth > 6) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== "node_modules" && !e.name.startsWith(".")) findLogs(p, depth + 1, out);
    } else if (/(?:^server.*\.log(?:\.[\w-]+)*|\.log)(?:\.gz)?$/i.test(e.name) && fs.statSync(p).size > 1024 * 1024) out.push(p);
  }
  return out;
}
const files = dirs.flatMap((d) => findLogs(d));
const seen = new Set<string>();
const logs = files.filter((f) => {
  if (/install\.log$/i.test(f)) return false;
  const k = `${path.basename(f)}|${fs.statSync(f).size}`;
  if (seen.has(k)) return false;
  seen.add(k);
  return true;
});

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
// Mesmo pré-filtro do índice de citações do app (support/log-citations-server.ts). Não rode junto com
// uma ingestão: a base sendo regravada deixa o índice incompleto e a cobertura sai menor.
const PATTERN = '(error|warn|warning|severe|fatal|info)\\s+\\[|caused by:|(exception|error)\\s*:|(mensagem|erro|no log)\\s*:|(mensage[mn]s?|erro|error|exceção)[^."]{0,40}["“]';
const chunks: { content: string; title: string | null; url: string }[] = [];
for (let from = 0; ; from += 1000) {
  const { data } = await db.from("kb_chunks").select("content, kb_documents(title, url)").filter("content", "imatch", PATTERN).order("id").range(from, from + 999);
  for (const r of (data ?? []) as unknown as { content: string; kb_documents: { title: string | null; url: string } | null }[]) if (r.kb_documents?.url) chunks.push({ content: r.content, title: r.kb_documents.title, url: r.kb_documents.url });
  if (!data || data.length < 1000) break;
}
const citations = buildCitationIndex(chunks);

type Agg = { sig: string; level: string; category: string; sample: string; causes: Set<string>; count: number; logs: Set<string> };
const agg = new Map<string, Agg>();
let totalErrors = 0;
let coveredErrors = 0;
const perLog: string[] = [];
for (const file of logs) {
  const a = createLogAggregator();
  const parser = new ChunkedLogParser(1, (e) => a.feed(e));
  const stream = file.endsWith(".gz") ? fs.createReadStream(file).pipe(zlib.createGunzip()) : fs.createReadStream(file);
  stream.setEncoding("utf8");
  try {
    await new Promise<void>((ok, fail) => stream.on("data", (c: string | Buffer) => parser.push(String(c))).on("end", () => ok()).on("error", fail));
  } catch (e) {
    perLog.push(`- ${file}: falha ao ler (${(e as Error).message})`);
    continue;
  }
  for (const e of parser.finish()) a.feed(e);
  const groups = a.result().errorGroups.filter((g: ErrorGroup) => g.level !== "WARN" && !isSlowMonitorLine(g.category));
  const documented = new Set(matchGroupsToCitations(groups, citations).keys());
  let logErr = 0;
  let logCov = 0;
  for (const g of groups) {
    logErr += g.count;
    // Mesmo critério do app: regra pela mensagem e pelas "Caused by:", ou artigo oficial que cita a mensagem.
    const covered = documented.has(g.signature) || KNOWN_ISSUES.some((k) => issueMatches(k, groupText(g)));
    if (covered) {
      logCov += g.count;
      continue;
    }
    const cur = agg.get(g.signature) ?? { sig: g.signature, level: g.level, category: g.category, sample: g.sample, causes: new Set<string>(), count: 0, logs: new Set<string>() };
    cur.count += g.count;
    cur.logs.add(file);
    for (const c of g.causes ?? []) if (cur.causes.size < 4) cur.causes.add(c.slice(0, 200));
    agg.set(g.signature, cur);
  }
  totalErrors += logErr;
  coveredErrors += logCov;
  perLog.push(`- ${path.basename(path.dirname(file))}/${path.basename(file)}: ${logErr} erros, ${logErr ? Math.round((100 * logCov) / logErr) : 100}% reconhecidos`);
}

const ranked = [...agg.values()].sort((a, b) => b.logs.size - a.logs.size || b.count - a.count);
const byCount = [...agg.values()].sort((a, b) => b.count - a.count);
const one = (x: string | undefined | null, n: number) => (x ?? "").replace(/\s+/g, " ").slice(0, n);
let out = `# Erros sem regra nos logs reais\n\n${logs.length} logs · ${totalErrors} erros · ${Math.round((100 * coveredErrors) / Math.max(1, totalErrors))}% reconhecidos · ${ranked.length} padrões sem regra\n\n${perLog.join("\n")}\n\n## Mais volume\n`;
for (const g of byCount.slice(0, 30)) out += `- ${g.count}× em ${g.logs.size} log(s) · ${g.category} · ${one(g.sample, 200)}${g.causes.size ? ` ‖ causa: ${one([...g.causes][g.causes.size - 1], 150)}` : ""}\n`;
out += "\n## Mais logs\n";
for (const g of ranked.slice(0, 40)) out += `- ${g.logs.size} logs · ${g.count}× · ${g.category} · ${one(g.sample, 200)}${g.causes.size ? ` ‖ causa: ${one([...g.causes][g.causes.size - 1], 150)}` : ""}\n`;
fs.mkdirSync(path.dirname(saida), { recursive: true });
fs.writeFileSync(saida, out);
console.log(`${logs.length} logs · ${Math.round((100 * coveredErrors) / Math.max(1, totalErrors))}% dos erros reconhecidos · ${ranked.length} padrões sem regra. Relatório em ${saida}`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
