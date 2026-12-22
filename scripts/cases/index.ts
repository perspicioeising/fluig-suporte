/**
 * Carga de casos resolvidos (Zendesk/Jira/KCS) pela LYNN Data (BigQuery). Roda na máquina do admin.
 *
 *   npm run casos -- descobrir            lista datasets, tabelas, colunas e linhas (sem custo de consulta)
 *   npm run casos -- descobrir --dataset=X  só um dataset
 *
 * As próximas etapas (amostra de 20 casos, carga) entram quando a estrutura real das tabelas for
 * conhecida. Nada aqui grava no BigQuery; a saída vai para scripts/cases/saida/ (fora do git).
 */
import fs from "node:fs";
import path from "node:path";
import { BigQuery } from "./bigquery";

const OUT = path.join("scripts", "cases", "saida");
const args = process.argv.slice(2);
const cmd = args[0];
const opt = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);

/** Tabelas de interesse (nomes dos produtos inscritos no Data Garden). */
const INTEREST = /zendesk|jira|artigos|kcs|slv_/i;

async function discover() {
  const bq = BigQuery.fromEnv();
  console.log(`Conta: ${bq.account} · projeto: ${bq.project} · região: ${bq.location}`);
  const datasets = opt("dataset") ? [opt("dataset")!] : await bq.listDatasets();
  console.log(`Datasets visíveis (${datasets.length}): ${datasets.join(", ") || "nenhum"}`);
  const report: Record<string, unknown> = { at: new Date().toISOString(), account: bq.account, project: bq.project, datasets: {} };
  for (const ds of datasets) {
    const tables = await bq.listTables(ds).catch((e: Error) => {
      console.log(`  ${ds}: sem acesso (${e.message})`);
      return [];
    });
    const entry: Record<string, unknown> = {};
    for (const t of tables) {
      if (!INTEREST.test(t.id) && !opt("dataset")) continue;
      const meta = await bq.table(ds, t.id).catch(() => null);
      if (!meta) continue;
      entry[t.id] = meta;
      console.log(`  ${ds}.${t.id} · ${t.type} · ${meta.rows.toLocaleString("pt-BR")} linhas · ${meta.columns.length} colunas`);
    }
    (report.datasets as Record<string, unknown>)[ds] = entry;
  }
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, "descoberta.json");
  fs.writeFileSync(file, JSON.stringify(report, null, 2));
  console.log(`\nColunas de cada tabela em ${file}`);
}

async function main() {
  if (cmd === "descobrir") return discover();
  console.log("Uso: npm run casos -- descobrir [--dataset=NOME]");
  process.exitCode = 1;
}

main().catch((e: Error) => {
  console.error(e.message);
  process.exitCode = 1;
});
