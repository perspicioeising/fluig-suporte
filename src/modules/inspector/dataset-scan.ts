/**
 * Raio-X de datasets customizados: lê o código JavaScript (Rhino, ES5) de cada dataset e descreve,
 * por regra, o que ele faz: colunas devolvidas, filtros lidos, datasets, serviços, banco e URLs que
 * usa, se grava dados e se é sincronizado, além de alertas de risco com a linha. Código puro (roda no
 * servidor e no navegador). A explicação em linguagem de negócio, com IA, parte destes fatos.
 */
import { ALERT_REFS, refsForDataset, type DatasetRefKey, type ResolvedRef } from "./dataset-docs";

export type AlertLevel = "alto" | "medio" | "baixo";
export type DatasetAlert = { level: AlertLevel; code: string; message: string; line: number | null };

export type DatasetAnalysis = {
  functions: { createDataset: boolean; defineStructure: boolean; onSync: boolean; onMobileSync: boolean };
  /** defineStructure com colunas e onSync com código: o Fluig guarda o resultado (sincronizado). */
  synced: boolean;
  columns: string[];
  /** addColumn com o nome numa variável (colunas montadas a partir da consulta). */
  dynamicColumns: boolean;
  /** Executa SQL (executeQuery, prepareStatement...). */
  dbAccess: boolean;
  /** A conexão JNDI vem de uma variável (às vezes de um filtro). */
  dynamicJdbc: boolean;
  /** Campos de constraint que o script lê (os filtros que ele entende). */
  constraints: string[];
  datasets: string[];
  /** getDataset com o nome numa variável: a dependência não dá para saber pelo código. */
  dynamicDatasets: boolean;
  /** Serviços cadastrados no Fluig (ServiceManager ou serviceCode do fluigAPI). */
  services: string[];
  /** Conexões JNDI (java:/jdbc/...). */
  jdbc: string[];
  tables: string[];
  urls: string[];
  /** APIs do fluigAPI usadas (getUserService, getDocumentService...). */
  sdk: string[];
  /** Indícios de que o script grava (SQL de escrita, POST/PUT/DELETE, criação de registros). */
  writes: string[];
  alerts: DatasetAlert[];
  lines: number;
};

/** Dataset da varredura, pronto para a tela (o código já vem com os segredos mascarados). */
export type DatasetItem = {
  id: string;
  description: string | null;
  active: boolean;
  /** Guardado no servidor do Fluig (serverOffline) ou em cache no mobile. */
  offline: boolean;
  mobileCache: boolean;
  syncError: string | null;
  code: string | null;
  /** Por que o código não veio (resposta grande demais, sem permissão...). */
  codeError?: string;
  analysis: DatasetAnalysis | null;
};

// ——— Leitura do código ———————————————————————————————————————————————————————————————

/**
 * Duas versões do código com o mesmo tamanho (os índices batem com o original, e as quebras de linha
 * ficam): `code` sem comentários e `bare` também sem o conteúdo das strings. Assim uma URL ou um
 * "select" dentro de comentário não conta, e "=>" dentro de string não vira alerta de ES6.
 */
export function stripCode(src: string): { code: string; bare: string } {
  const code: string[] = [];
  const bare: string[] = [];
  let i = 0;
  const push = (c: string, inString: boolean, inComment: boolean) => {
    const keep = c === "\n" || c === "\r" ? c : null;
    code.push(inComment ? (keep ?? " ") : c);
    bare.push(inComment || inString ? (keep ?? " ") : c);
  };
  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    if (c === "/" && n === "/") {
      while (i < src.length && src[i] !== "\n") push(src[i++], false, true);
      continue;
    }
    if (c === "/" && n === "*") {
      push(src[i++], false, true);
      push(src[i++], false, true);
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) push(src[i++], false, true);
      if (i < src.length) {
        push(src[i++], false, true);
        push(src[i++], false, true);
      }
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      push(c, false, false);
      i++;
      while (i < src.length && src[i] !== c) {
        if (src[i] === "\\" && i + 1 < src.length) {
          push(src[i++], true, false);
        }
        if (c !== "`" && src[i] === "\n") break; // string sem fechar: para na linha
        push(src[i++], true, false);
      }
      if (i < src.length && src[i] === c) push(src[i++], false, false);
      continue;
    }
    push(c, false, false);
    i++;
  }
  return { code: code.join(""), bare: bare.join("") };
}

const lineAt = (src: string, index: number) => {
  let n = 1;
  for (let i = 0; i < index && i < src.length; i++) if (src.charCodeAt(i) === 10) n++;
  return n;
};

const uniq = (xs: string[]) => [...new Set(xs.map((x) => x.trim()).filter(Boolean))];

/** Corpo de `function nome(...) { ... }` em `bare` (chaves contadas sem strings e comentários). */
export function functionBody(bare: string, name: string): { start: number; end: number; body: string } | null {
  const m = new RegExp(`\\bfunction\\s+${name}\\s*\\([^)]*\\)\\s*\\{`).exec(bare);
  if (!m) return null;
  const start = m.index + m[0].length;
  let depth = 1;
  for (let i = start; i < bare.length; i++) {
    if (bare[i] === "{") depth++;
    else if (bare[i] === "}" && --depth === 0) return { start, end: i, body: bare.slice(start, i) };
  }
  return { start, end: bare.length, body: bare.slice(start) };
}

/** Faixas [início, fim) dos blocos de laço (for/while/do) em `bare`. */
function loopRanges(bare: string): [number, number][] {
  const out: [number, number][] = [];
  for (const m of bare.matchAll(/\b(?:for|while)\s*\(|\bdo\s*\{/g)) {
    let i = m.index + m[0].length;
    if (m[0].endsWith("(")) {
      let depth = 1;
      while (i < bare.length && depth > 0) {
        if (bare[i] === "(") depth++;
        else if (bare[i] === ")") depth--;
        i++;
      }
      while (i < bare.length && /\s/.test(bare[i])) i++;
      if (bare[i] !== "{") continue; // laço de uma instrução só: ignora (raro em dataset)
      i++;
    }
    let depth = 1;
    const start = i;
    while (i < bare.length && depth > 0) {
      if (bare[i] === "{") depth++;
      else if (bare[i] === "}") depth--;
      i++;
    }
    out.push([start, i]);
  }
  return out;
}

// ——— Segredos ———————————————————————————————————————————————————————————————————————

const SECRET_ASSIGN = /(\b(?:pass(?:word|wd)?|senha|pwd|secret|client_?secret|token|api_?key|access_?key)\b["']?\s*[:=]\s*)(["'])([^"'\n]{3,})\2/gi;
const SECRET_ARG = /(\(\s*["'](?:pass(?:word|wd)?|senha|pwd|secret|token|api_?key)["']\s*,\s*)(["'])([^"'\n]{3,})\2/gi;
const BASIC_LITERAL = /(["']Basic\s+)([A-Za-z0-9+/=]{8,})(["'])/g;
const URL_PASSWORD = /([?&;](?:password|pwd|senha)=)([^&;"'\s]{3,})/gi;

/** Troca valores de senha, token e Basic escritos no código por "••••" (antes de mostrar ou da IA). */
export function maskCodeSecrets(src: string): string {
  return src
    .replace(SECRET_ASSIGN, (_m, pre: string, q: string) => `${pre}${q}••••${q}`)
    .replace(SECRET_ARG, (_m, pre: string, q: string) => `${pre}${q}••••${q}`)
    .replace(BASIC_LITERAL, (_m, pre: string, _v: string, q: string) => `${pre}••••${q}`)
    .replace(URL_PASSWORD, (_m, pre: string) => `${pre}••••`);
}

// ——— Análise ————————————————————————————————————————————————————————————————————————

const SQL_WORDS = new Set(["select", "where", "set", "values", "dual", "delete", "insert", "update", "table", "into", "from", "join", "the", "uma", "dos", "das", "com", "por", "para"]);
const WRITE_SDK = /\b(createCard|updateCardData|deleteCard|createDocument|createFolder|startProcess|saveAndSendTask|takeProcessTask|cancelInstance|setTasksComments|createColleague|updateColleague|addDataset|updateDataset)\s*\(/g;

export function analyzeDataset(src: string): DatasetAnalysis {
  const { code, bare } = stripCode(src);
  const alerts: DatasetAlert[] = [];
  const alert = (level: AlertLevel, codeId: string, message: string, index: number | null) => {
    if (!alerts.some((a) => a.code === codeId)) alerts.push({ level, code: codeId, message, line: index === null ? null : lineAt(src, index) });
  };
  const all = (re: RegExp, text = code) => [...text.matchAll(re)];

  const fCreate = functionBody(bare, "createDataset");
  const fStruct = functionBody(bare, "defineStructure");
  const fSync = functionBody(bare, "onSync");
  const fMobile = functionBody(bare, "onMobileSync");
  const hasBody = (f: { body: string } | null) => !!f && f.body.replace(/\s+/g, "").length > 0;

  // Com objeto (dataset.addColumn) ou solto (addColumn no defineStructure).
  const columns = uniq(all(/\baddColumn\(\s*["']([^"']+)["']/g).map((m) => m[1]));
  const dynamicColumns = all(/\baddColumn\(\s*(?!["'\s])/g, bare).length > 0;
  const constraints = uniq([
    ...all(/fieldName\s*(?:===?|!==?)\s*["']([^"']+)["']/g).map((m) => m[1]),
    ...all(/fieldName\s*\.\s*(?:equals(?:IgnoreCase)?)\(\s*["']([^"']+)["']/g).map((m) => m[1]),
    ...all(/["']([^"']+)["']\s*(?:===?)\s*[\w.$[\]]*fieldName\b/g).map((m) => m[1]),
    ...all(/["']([^"']+)["']\s*\.\s*equals(?:IgnoreCase)?\(\s*[\w.$[\]]*fieldName\s*\)/g).map((m) => m[1]),
  ]);
  // DatasetFactory.getDataset e a forma nova datasets.get("x").search({...}) (TDN "Acessando Datasets").
  const datasets = uniq([
    ...all(/DatasetFactory\.getDataset\(\s*["']([^"']+)["']/g).map((m) => m[1]),
    ...all(/\bdatasets\.get\(\s*["']([^"']+)["']/g).map((m) => m[1]),
  ]);
  const dynamicDatasets = all(/(?:DatasetFactory\.getDataset|\bdatasets\.get)\(\s*(?!["'\s])/g, bare).length > 0;
  const services = uniq([
    ...all(/ServiceManager\.getService(?:Instance)?\(\s*["']([^"']+)["']/g).map((m) => m[1]),
    ...all(/serviceCode["']?\s*:\s*["']([^"']+)["']/g).map((m) => m[1]),
  ]);
  // Só o nome inteiro em texto ("java:/jdbc/X"); "/jdbc/" + variavel é conexão dinâmica.
  const jdbc = uniq(all(/lookup\(\s*["']([^"']*(?:jdbc|java:)[^"']*)["']\s*\)/gi).map((m) => m[1]));
  const dbAccess = /\b(?:executeQuery|executeUpdate|prepareStatement|createStatement|getConnection)\s*\(/.test(bare);
  const dynamicJdbc = dbAccess && jdbc.length === 0 && /\blookup\s*\(/.test(bare);
  const urls = uniq(all(/https?:\/\/[^\s"'`<>\\)]+/g).map((m) => m[0].replace(/[.,;]+$/, ""))).slice(0, 20);
  const sdk = uniq(all(/fluigAPI\.(get\w+)\(/g, bare).map((m) => m[1]));

  // Texto das strings, em ordem (o SQL costuma vir quebrado em pedaços concatenados). Entre um pedaço
  // e outro entra "?": em 'FROM ' + tabela + ' m', o "m" (apelido) não vira tabela.
  const literals = all(/(["'])((?:\\.|(?!\1)[^\\\n])*)\1/g).map((m) => ({ text: m[2], index: m.index }));
  const sqlText = literals.map((l) => l.text).join(" ? ");
  const tables = uniq(
    [...sqlText.matchAll(/\b(?:from|join|into|update)\s+\[?([A-Za-z_][\w$#]*(?:\.[\w$#]+)*)\]?/gi)]
      .map((m) => m[1])
      .filter((t) => !SQL_WORDS.has(t.toLowerCase()) && !/^\d/.test(t) && t.length > 2),
  ).slice(0, 30);

  const writes = uniq([
    ...[...sqlText.matchAll(/\b(insert\s+into|update\s+[\w.[\]]+\s+set|delete\s+from|merge\s+into|truncate\s+table)\b/gi)].map((m) => m[1].split(/\s+/)[0].toUpperCase()),
    ...all(/\bexecuteUpdate\s*\(/g, bare).map(() => "executeUpdate"),
    ...all(/method["']?\s*:\s*["'](post|put|patch|delete)["']/gi).map((m) => `HTTP ${m[1].toUpperCase()}`),
    ...all(WRITE_SDK, bare).map((m) => m[1]),
  ]);

  // Alertas.
  for (const re of [SECRET_ASSIGN, SECRET_ARG, BASIC_LITERAL, URL_PASSWORD]) {
    re.lastIndex = 0;
    const m = re.exec(code);
    if (m) {
      alert("alto", "credencial", "Senha, token ou usuário/senha escritos no código. Mova para um serviço cadastrado no Fluig (Painel de Controle › Serviços) ou parâmetro protegido.", m.index);
      break;
    }
  }
  // Sincronizado pode ter só defineStructure + onSync.
  if (!fCreate && !fSync) alert("alto", "sem-createDataset", "Não tem createDataset nem onSync: o dataset não monta resultado.", null);
  const sqlFilter = constraints.find((c) => /query|sql|consulta|select/i.test(c));
  if (sqlFilter && dbAccess) {
    const at = code.search(new RegExp(`["']${sqlFilter.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["']`));
    alert("alto", "sql-externo", `Executa no banco o SQL recebido no filtro "${sqlFilter}": quem chama o dataset (inclusive pelo navegador) consegue rodar qualquer consulta. Fixe o SQL no script e receba só os valores.`, at >= 0 ? at : null);
  }
  const es6 = /\b(?:let|const)\s+[A-Za-z_$[{]|=>|`|\bclass\s+[A-Z]/.exec(bare);
  if (es6) alert("medio", "es6", "Sintaxe ES6 (let/const, =>, crase ou class): os scripts do servidor rodam no Rhino (ES5) e podem não compilar. Use var e function.", es6.index);
  const conn = /\.getConnection\s*\(/.exec(bare);
  if (conn) {
    if (!/\.close\s*\(\s*\)/.test(bare)) alert("alto", "conexao-aberta", "Abre conexão com o banco e não fecha (close). Esgota o pool de conexões com o uso.", conn.index);
    else if (!/\bfinally\b/.test(bare)) alert("baixo", "conexao-sem-finally", "Fecha a conexão com o banco fora de um bloco finally: se der erro no meio, ela fica aberta.", conn.index);
  }
  // A outra aspa pode estar dentro da string ("WHERE X = '" + valor + "'").
  const concat = /(["'])(?:(?!\1)[^\n])*\b(?:where|and|or|values|set|in)\b(?:(?!\1)[^\n])*\1\s*\+\s*[A-Za-z_$(]/i.exec(code);
  if (concat && tables.length > 0) {
    alert("alto", "sql-concatenado", "Monta o SQL concatenando valores (ex.: o filtro recebido): risco de SQL injection e de erro com aspas. Use PreparedStatement com parâmetros (?).", concat.index);
  }
  const loops = loopRanges(bare);
  const inLoop = all(/(?:DatasetFactory\.getDataset|\bdatasets\.get)\s*\(/g, bare).find((m) => loops.some(([a, b]) => m.index >= a && m.index < b));
  if (inLoop) alert("medio", "dataset-em-laco", "Chama outro dataset dentro de um laço: uma consulta por linha, lento com volume. Busque tudo de uma vez com constraints.", inLoop.index);
  // Problema conhecido: no servidor o getDataset devolve objeto Java, não o JSON do navegador.
  const valuesJson = /DatasetFactory\.getDataset\s*\(/.test(bare) ? /\.values\s*(?:\[|\.length\b)/.exec(bare) : null;
  if (valuesJson) {
    alert("medio", "values-json", 'Lê o resultado de DatasetFactory.getDataset como JSON (values[i].coluna). No servidor o retorno é um objeto Java: use getValue(i, "coluna") percorrendo rowsCount.', valuesJson.index);
  }
  const swallow = /catch\s*\(\s*[\w$]+\s*\)\s*\{\s*\}/.exec(bare);
  if (swallow) alert("medio", "erro-ignorado", "Bloco catch vazio: o erro é engolido e o dataset devolve vazio sem registrar nada no log.", swallow.index);
  // 127.0.0.1: o próprio servidor (comum para chamar o Fluig local); não é endereço de outra máquina.
  const ipUrl = /https?:\/\/(?!127\.)\d{1,3}(?:\.\d{1,3}){3}/.exec(code);
  if (ipUrl) alert("medio", "ip-fixo", "Endereço por IP fixo no código: quebra ao trocar de servidor. Use um serviço cadastrado no Fluig.", ipUrl.index);
  const plainHttp = /http:\/\/(?!localhost|127\.)/.exec(code);
  if (plainHttp) alert("baixo", "sem-https", "Integração por http (sem TLS): os dados trafegam sem criptografia.", plainHttp.index);
  const external = services.length + jdbc.length + urls.length + datasets.length + sdk.length > 0 || dbAccess;
  if (fCreate && external && constraints.length === 0 && !/\bconstraints\s*\[/.test(bare) && !/constraints\.length/.test(bare)) {
    alert("baixo", "sem-filtro", "Não lê os filtros (constraints): sempre consulta tudo, mesmo quando quem chama quer um registro só.", fCreate.start);
  }
  if (writes.length > 0) alert("medio", "grava", `Além de consultar, grava dados (${writes.slice(0, 4).join(", ")}). Chamar o dataset tem efeito: cuidado ao testar.`, null);

  const order: Record<AlertLevel, number> = { alto: 0, medio: 1, baixo: 2 };
  alerts.sort((a, b) => order[a.level] - order[b.level]);

  return {
    functions: { createDataset: !!fCreate, defineStructure: !!fStruct, onSync: !!fSync, onMobileSync: !!fMobile },
    // Sincronização no Fluig: defineStructure com colunas e onSync implementado.
    synced: !!fStruct && /\baddColumn\s*\(/.test(fStruct.body) && hasBody(fSync),
    columns,
    dynamicColumns,
    dbAccess,
    dynamicJdbc,
    constraints,
    datasets,
    dynamicDatasets,
    services,
    jdbc,
    tables,
    urls,
    sdk,
    writes,
    alerts,
    lines: src.split("\n").length,
  };
}

// ——— Leitura da API —————————————————————————————————————————————————————————————————

/** Um item de GET /dataset/api/v2/datasets (expand=datasetImpl) → DatasetItem. */
export function datasetItemFrom(raw: Record<string, unknown>, codeError?: string): DatasetItem | null {
  const id = typeof raw.datasetId === "string" ? raw.datasetId : "";
  if (!id) return null;
  const impl = typeof raw.datasetImpl === "string" && raw.datasetImpl.trim() ? raw.datasetImpl : null;
  const syncError = raw.syncStatusError === true ? (typeof raw.syncDetails === "string" && raw.syncDetails.trim() ? raw.syncDetails.trim() : "falha na sincronização") : null;
  return {
    id,
    description: typeof raw.datasetDescription === "string" && raw.datasetDescription.trim() ? raw.datasetDescription.trim() : null,
    active: raw.active !== false,
    offline: raw.serverOffline === true,
    mobileCache: raw.mobileCache === true || raw.offlineMobileCache === true,
    syncError,
    code: impl ? maskCodeSecrets(impl) : null,
    codeError: impl ? undefined : (codeError ?? "O Fluig não devolveu o código deste dataset."),
    // Analisa o original (o alerta de credencial precisa ver o valor); o que sai é o mascarado.
    analysis: impl ? analyzeDataset(impl) : null,
  };
}

/** Quem chama cada dataset (o inverso de `datasets`), só entre os da varredura. */
export function usedByMap(items: DatasetItem[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  const ids = new Map(items.map((i) => [i.id.toLowerCase(), i.id]));
  for (const it of items) {
    for (const dep of it.analysis?.datasets ?? []) {
      const target = ids.get(dep.toLowerCase());
      if (!target || target === it.id) continue;
      map.set(target, [...(map.get(target) ?? []), it.id]);
    }
  }
  return map;
}

/** Lista de datasets (busca por nome): começa com o termo primeiro, depois contém; até 30. */
export function filterDatasetList<T extends { id: string; description: string | null }>(items: T[], term: string, max = 30): T[] {
  const t = term.trim().toLowerCase();
  if (!t) return items.slice(0, max);
  const starts: T[] = [];
  const contains: T[] = [];
  for (const it of items) {
    const id = it.id.toLowerCase();
    if (id.startsWith(t)) starts.push(it);
    else if (id.includes(t) || (it.description ?? "").toLowerCase().includes(t)) contains.push(it);
  }
  return [...starts, ...contains].slice(0, max);
}

// ——— Textos ————————————————————————————————————————————————————————————————————————

const list = (xs: string[], max = 6) => (xs.length <= max ? xs.join(", ") : `${xs.slice(0, max).join(", ")} e mais ${xs.length - max}`);

/** Resumo por regra, em uma ou duas frases ("o que faz" sem IA). */
export function describeDataset(a: DatasetAnalysis): string {
  const parts: string[] = [];
  const sources: string[] = [];
  const via = a.jdbc.length ? ` pela conexão ${list(a.jdbc, 2)}` : a.dynamicJdbc ? " (conexão definida numa variável)" : "";
  if (a.tables.length) sources.push(`consulta ${a.tables.length === 1 ? "a tabela" : "as tabelas"} ${list(a.tables, 4)}${via}`);
  else if (a.jdbc.length || a.dbAccess) sources.push(`executa SQL no banco${via}`);
  if (a.services.length) sources.push(`chama ${a.services.length === 1 ? "o serviço" : "os serviços"} ${list(a.services, 4)}`);
  if (a.urls.length && !a.services.length) sources.push(`chama ${a.urls.length === 1 ? "o endereço" : "os endereços"} ${list(a.urls, 2)}`);
  if (a.datasets.length) sources.push(`usa ${a.datasets.length === 1 ? "o dataset" : "os datasets"} ${list(a.datasets, 4)}`);
  if (a.sdk.length) sources.push(`usa as APIs ${list(a.sdk, 3)} do Fluig`);
  if (sources.length) parts.push(`${sources.join("; ").replace(/^./, (c) => c.toUpperCase())}.`);
  else if (a.columns.length) parts.push("Monta o resultado no próprio script (sem banco, serviço ou outro dataset).");
  if (a.columns.length) parts.push(`Devolve ${a.columns.length} coluna(s): ${list(a.columns, 8)}${a.dynamicColumns ? ", além de colunas montadas na hora" : ""}.`);
  else if (a.dynamicColumns) parts.push("As colunas são montadas na hora, a partir do resultado.");
  if (a.constraints.length) parts.push(`Filtra por ${list(a.constraints, 6)}.`);
  if (a.writes.length) parts.push(`Também grava dados (${list(a.writes, 3)}).`);
  if (a.synced) parts.push("É sincronizado: o Fluig guarda o resultado e atualiza pelo onSync.");
  return parts.join(" ") || "O código não mostra consultas nem colunas.";
}

/** Documentação de um dataset em Markdown (para entregar ao cliente ou colar no chamado). */
export function datasetMarkdown(
  item: DatasetItem,
  usedBy: string[],
  explanation?: string | null,
  refs: Partial<Record<DatasetRefKey, ResolvedRef>> = {},
): string {
  const a = item.analysis;
  const out: string[] = [`# Dataset \`${item.id}\``];
  if (item.description) out.push(item.description);
  out.push(`- Situação: ${item.active ? "ativo" : "inativo"}${item.offline ? " · guardado no servidor (offline)" : ""}${item.mobileCache ? " · cache no mobile" : ""}`);
  if (!a) {
    out.push(`\n_${item.codeError ?? "Código indisponível."}_`);
    return out.join("\n");
  }
  out.push(`- Resumo: ${describeDataset(a)}`);
  if (explanation) out.push("", "## Explicação", explanation.trim());
  const section = (title: string, xs: string[]) => {
    if (xs.length) out.push("", `## ${title}`, ...xs.map((x) => `- \`${x}\``));
  };
  section("Colunas devolvidas", a.columns);
  section("Filtros (constraints) lidos", a.constraints);
  section("Datasets usados", a.datasets);
  section("Usado por (datasets)", usedBy);
  section("Serviços do Fluig", a.services);
  section("Conexões de banco", a.jdbc);
  section("Tabelas", a.tables);
  section("Endereços", a.urls);
  section("APIs do Fluig", a.sdk);
  section("Gravações", a.writes);
  if (a.alerts.length) {
    out.push("", "## Alertas");
    for (const al of a.alerts) {
      const ref = (ALERT_REFS[al.code] ?? []).map((k) => refs[k]).find(Boolean);
      out.push(`- **${al.level}**${al.line ? ` (linha ${al.line})` : ""}: ${al.message}${ref ? ` Ver: [${ref.title}](${ref.url})` : ""}`);
    }
  }
  const docs = refsForDataset(a, item).map((k) => refs[k]).filter((r): r is ResolvedRef => !!r);
  if (docs.length) {
    out.push("", "## Documentação oficial relacionada");
    for (const r of docs) out.push(`- [${r.title}](${r.url})`);
  }
  out.push("", `_Gerado pelo Fluig Hubble a partir do código do dataset (${a.lines} linhas)._`);
  return out.join("\n");
}

/** Inventário de todos os datasets da varredura (tabela Markdown). */
export function inventoryMarkdown(items: DatasetItem[]): string {
  const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\s+/g, " ");
  const rows = items.map((i) => {
    const a = i.analysis;
    const uses = a ? [...a.tables.map((t) => `tabela ${t}`), ...a.services.map((s) => `serviço ${s}`), ...a.datasets.map((d) => `dataset ${d}`)] : [];
    return `| \`${i.id}\` | ${cell(i.description ?? "")} | ${i.active ? "ativo" : "inativo"} | ${cell(list(uses, 4))} | ${a ? a.alerts.filter((x) => x.level === "alto").length : "—"} |`;
  });
  return ["| Dataset | Descrição | Situação | Usa | Alertas altos |", "|---|---|---|---|---|", ...rows].join("\n");
}

/**
 * Troca [L12] / [L12-L20] da explicação por links "#ds-line-12" (só para linhas que existem), para
 * a tela abrir o código naquela linha. Não toca em blocos de código.
 */
export function linkCodeLines(text: string, lines: number): string {
  return text
    .split(/(```[\s\S]*?```|`[^`\n]*`)/g)
    .map((part, i) =>
      i % 2 === 1
        ? part
        : part.replace(/\[L(\d{1,6})(?:\s*[-–]\s*L?(\d{1,6}))?\]/g, (m, a: string, b?: string) =>
            Number(a) >= 1 && Number(a) <= lines ? `[\\[L${a}${b ? `-L${b}` : ""}\\]](#ds-line-${a})` : m,
          ),
    )
    .join("");
}

/** Código com o número da linha (para a IA citar [L12]). */
export function numberedCode(src: string, maxChars = 30_000): string {
  const lines = src.split("\n");
  const out: string[] = [];
  let used = 0;
  for (let i = 0; i < lines.length; i++) {
    const l = `${i + 1}| ${lines[i].replace(/\r$/, "")}`;
    if (used + l.length > maxChars) {
      out.push(`… (código cortado na linha ${i}; o resto não foi enviado)`);
      break;
    }
    out.push(l);
    used += l.length + 1;
  }
  return out.join("\n");
}
