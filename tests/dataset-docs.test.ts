import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ALERT_REFS, DATASET_REFS, refsForDataset } from "@/modules/inspector/dataset-docs";
import { analyzeDataset, datasetItemFrom, datasetMarkdown } from "@/modules/inspector/dataset-scan";

const JDBC = `function createDataset(fields, constraints, sortFields) {
  var ds = DatasetBuilder.newDataset();
  ds.addColumn("PEDIDO");
  var p = "";
  for (var i = 0; i < constraints.length; i++) { if (constraints[i].fieldName == "PEDIDO") p = constraints[i].initialValue; }
  var conn = new javax.naming.InitialContext().lookup("java:/jdbc/ErpDS").getConnection();
  var rs = conn.createStatement().executeQuery("SELECT NUM FROM PEDIDOS WHERE NUM = '" + p + "'");
  return ds;
}`;

test("todo alerta do Raio-X tem artigo oficial (ALERT_REFS cobre os códigos do analisador)", () => {
  const src = readFileSync("src/modules/inspector/dataset-scan.ts", "utf8");
  const codes = [...src.matchAll(/alert\("(?:alto|medio|baixo)",\s*"([\w-]+)"/g)].map((m) => m[1]);
  assert.ok(codes.length >= 14, codes.join());
  for (const c of codes) assert.ok(ALERT_REFS[c]?.length, `alerta sem artigo: ${c}`);
  for (const keys of Object.values(ALERT_REFS)) for (const k of keys) assert.ok(DATASET_REFS[k], `chave sem URL: ${k}`);
});

test("refsForDataset: artigos dos alertas altos primeiro, depois os dos fatos e os gerais", () => {
  const refs = refsForDataset(analyzeDataset(JDBC));
  assert.deepEqual(refs.slice(0, 3), ["sql-injection", "banco", "banco-conexao"], refs.join());
  assert.ok(refs.includes("constraints"));
  assert.deepEqual(refs.slice(-3), ["desenvolvimento", "avancado", "scaffolding"]);
  assert.equal(new Set(refs).size, refs.length, "sem repetir");
  const sync = refsForDataset(analyzeDataset(`function defineStructure(){ addColumn("ID"); } function onSync(d){ return DatasetBuilder.newDataset(); }`), { mobileCache: true });
  assert.ok(sync.includes("sincronizacao") && sync.includes("offline"));
  const api = refsForDataset(analyzeDataset(`function createDataset(){ var c = fluigAPI.getAuthorizeClientService(); }`));
  assert.ok(api.includes("api"));
});

test("values-json: ler o getDataset como JSON no servidor vira alerta (problema conhecido)", () => {
  const a = analyzeDataset(`function createDataset(f, c, s) {
  var ds = DatasetBuilder.newDataset();
  var r = DatasetFactory.getDataset("colleague", null, null, null);
  for (var i = 0; i < r.values.length; i++) { ds.addRow([r.values[i].login]); }
  return ds;
}`);
  const al = a.alerts.find((x) => x.code === "values-json");
  assert.ok(al && al.line === 4, JSON.stringify(a.alerts));
  assert.ok(!analyzeDataset(`function createDataset(){ var r = DatasetFactory.getDataset("x"); r.getValue(0, "a"); }`).alerts.some((x) => x.code === "values-json"));
});

test("datasetMarkdown: alerta com o artigo e seção de documentação oficial", () => {
  const item = datasetItemFrom({ datasetId: "ds_pedido", datasetImpl: JDBC })!;
  const refs = {
    "sql-injection": { key: "sql-injection" as const, title: "Erro Possible SQL Injection", url: "https://central/sqli" },
    desenvolvimento: { key: "desenvolvimento" as const, title: "Desenvolvimento de Datasets", url: "https://tdn/dev" },
  };
  const md = datasetMarkdown(item, [], null, refs);
  assert.match(md, /\*\*alto\*\* \(linha 7\): Monta o SQL concatenando.*Ver: \[Erro Possible SQL Injection\]\(https:\/\/central\/sqli\)/);
  assert.match(md, /## Documentação oficial relacionada\n- \[Erro Possible SQL Injection\]\(https:\/\/central\/sqli\)\n- \[Desenvolvimento de Datasets\]\(https:\/\/tdn\/dev\)/);
  assert.ok(!/Documentação oficial/.test(datasetMarkdown(item, [], null, {})), "sem artigos resolvidos, sem a seção");
});

test("Acessando Datasets: ligado quando o dataset chama outro (getDataset ou datasets.get)", () => {
  const novo = analyzeDataset(`function createDataset(fields, constraints, sortFields) {
  var ds = DatasetBuilder.newDataset();
  ds.addColumn("ID");
  var docs = datasets.get("document").search({ "documentType": ["1", "2"], "limit": 50 });
  for (var i = 0; i < docs.length; i++) ds.addRow([docs[i]["documentPK.documentId"]]);
  return ds;
}`);
  assert.deepEqual(novo.datasets, ["document"]);
  assert.ok(refsForDataset(novo).includes("acessando"));
  const dinamico = analyzeDataset(`function createDataset(f, c, s) { var n = "x"; var r = datasets.get(n).search({}); return null; }`);
  assert.equal(dinamico.dynamicDatasets, true);
  assert.ok(refsForDataset(dinamico).includes("acessando"));
  assert.equal(DATASET_REFS.acessando, "https://tdn.totvs.com/display/fluig/Acessando+Datasets");
  for (const code of ["dataset-em-laco", "values-json", "sem-filtro"]) assert.ok(ALERT_REFS[code].includes("acessando"), code);
});

test("datasets.get dentro de laço também gera o alerta de dataset em laço", () => {
  const a = analyzeDataset(`function createDataset(f, constraints, s) {
  var ds = DatasetBuilder.newDataset();
  for (var i = 0; i < 10; i++) { var r = datasets.get("colleague").search({ "colleagueId": { "value": [String(i)] } }); }
  return ds;
}`);
  assert.ok(a.alerts.some((x) => x.code === "dataset-em-laco"));
});
