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
import { sample } from "./sample";
import { sampleZendesk } from "./zendesk";
import { buildZendeskQueue, loadZendeskCases } from "./zendesk-load";
import { compareModels } from "./compare-models";
import { reviewDivergent } from "./review-divergent";
import { rescrubCases } from "./rescrub";
import { backfillZendeskLinks } from "./backfill-links";
import { sampleBySquad } from "./sample-by-squad";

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

const JIRA = "shd_totvs_monitoriaqa_base_de_dados_do_jira_software";
const KCS = "shd_totvs_monitoriaqa_base_artigos_zendesk_kcs";
/** Issues do Fluig (projeto, produto ou linha com "fluig"), sem as apagadas, uma versão por issue. */
const FLUIG_ISSUES = `
  select issue_key, project_key, project_name, produto, type_name, statuscategory, created, components
  from \`${JIRA}.jira_gold_issues\`
  where coalesce(mdmDeleted, false) = false
    and (lower(project_name) like '%fluig%' or lower(coalesce(produto, '')) like '%fluig%' or lower(project_key) like '%fluig%')
  qualify row_number() over (partition by issue_key order by mdmCounterForEntity desc) = 1`;

/**
 * Só contagens agregadas (nenhum texto de cliente). As views recalculam a partir da tabela bruta, então
 * cada consulta lê ~2 GB mesmo com poucas colunas: lê as issues do Fluig UMA vez e conta aqui.
 * Comentários e campos personalizados: só a estimativa de leitura (sem rodar).
 */
async function profile() {
  const bq = BigQuery.fromEnv();
  const sql = `select issue_key, project_key, project_name, type_name, statuscategory, extract(year from created) ano, components from (${FLUIG_ISSUES})`;
  const bytes = await bq.estimate(sql);
  console.log(`Issues do Fluig: lê ${(bytes / 1024 ** 3).toFixed(2)} GB (≈ US$ ${((bytes / 1024 ** 4) * 6.25).toFixed(3)})`);
  type R = { issue_key: string; project_key: string; project_name: string; type_name: string; statuscategory: string; ano: string; components: string | null };
  const rows = await bq.query<R>(sql, { maxBytes: Math.ceil(bytes * 1.2) });
  const count = (key: (r: R) => string) => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + 1);
    return [...m].sort((x, y) => y[1] - x[1]);
  };
  const result: Record<string, unknown> = {
    at: new Date().toISOString(),
    total: rows.length,
    projetos: count((r) => `${r.project_key} · ${r.project_name}`),
    tipos: count((r) => `${r.type_name} · ${r.statuscategory}`),
    anos_tipo: count((r) => `${r.ano} · ${r.type_name}`).sort((x, y) => y[0].localeCompare(x[0])),
    componentes: count((r) => r.components ?? "(sem componente)").slice(0, 40),
  };
  console.log(`\nTotal de issues do Fluig: ${rows.length.toLocaleString("pt-BR")}`);
  for (const k of ["projetos", "tipos", "anos_tipo", "componentes"]) {
    console.log(`\n## ${k}`);
    for (const [n, c] of (result[k] as [string, number][]).slice(0, 45)) console.log(`  ${c.toLocaleString("pt-BR").padStart(7)}  ${n}`);
  }
  for (const [name, t] of [["comentários", "jira_gold_comments"], ["campos personalizados", "jira_gold_customfields_full"], ["artigos KCS", ""]] as const) {
    const q = t ? `select issue_key from \`${JIRA}.${t}\`` : `select id from \`${KCS}.artigos\``;
    const b = await bq.estimate(q);
    console.log(`\nLer ${name}: ${(b / 1024 ** 3).toFixed(2)} GB (≈ US$ ${((b / 1024 ** 4) * 6.25).toFixed(3)})`);
  }
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, "perfil.json"), JSON.stringify(result, null, 2));
}

async function main() {
  if (cmd === "descobrir") return discover();
  if (cmd === "perfil") return profile();
  if (cmd === "fila-zendesk") {
    const twoYears = new Date(Date.now() - 730 * 86_400_000).toISOString().slice(0, 10);
    return buildZendeskQueue(BigQuery.fromEnv(), OUT, opt("desde") ?? twoYears, Number(opt("max-gb") ?? 120));
  }
  if (cmd === "links-zendesk") return backfillZendeskLinks(OUT);
  if (cmd === "amostra-squads") return sampleBySquad(OUT, Number(opt("por") ?? 5));
  if (cmd === "reanonimizar") return rescrubCases();
  if (cmd === "revisar") return reviewDivergent(OUT, (opt("ids") ?? "").split(",").map((x) => x.trim()).filter(Boolean), opt("modelo") ?? "gpt-4.1-mini");
  if (cmd === "comparar-modelos") return compareModels(OUT, (opt("modelos") ?? "gpt-4.1-mini,gpt-4.1-nano").split(",").map((m) => m.trim()).filter(Boolean), Number(opt("n") ?? 20));
  if (cmd === "carregar-zendesk") return loadZendeskCases(OUT, Number(opt("limite") ?? 200), { model: opt("modelo"), filter: opt("filtro") === "todos" ? "todos" : "util", retryErrors: args.includes("--refazer-erros") });
  if (cmd === "amostra-zendesk") return sampleZendesk(BigQuery.fromEnv(), OUT, Number(opt("n") ?? 20), Number(opt("max-gb") ?? 120));
  if (cmd === "amostra") return sample(BigQuery.fromEnv(), JIRA, OUT, Number(opt("n") ?? 10));
  console.log("Uso: npm run casos -- descobrir [--dataset=NOME] | perfil | amostra [--n=10] | amostra-zendesk [--n=20] [--max-gb=120] | fila-zendesk [--desde=AAAA-MM-DD] [--max-gb=120] | carregar-zendesk [--limite=200] [--modelo=gpt-4.1-mini] [--filtro=util|todos] [--refazer-erros] | links-zendesk | amostra-squads [--por=5]");
  process.exitCode = 1;
}

main().catch((e: Error) => {
  console.error(e.message);
  process.exitCode = 1;
});
