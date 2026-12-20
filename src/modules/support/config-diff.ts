/**
 * Comparação de dois arquivos de configuração do Fluig (funções puras, testadas).
 *  - compareConfigs: diferenças por assunto (memória, datasources, filas, HTTP, logs, propriedades),
 *    separando as "esperadas" entre ambientes/nós (IP, nome do servidor, banco/usuário).
 *  - diffLines: diferença linha a linha do texto (LCS), agrupada em trechos com contexto.
 */

import type { ParsedConfig } from "./config-parser";
import { describeJdbc } from "./config-format";

export type DiffStatus = "igual" | "diferente" | "so-a" | "so-b";

export type DiffRow = {
  key: string;
  label: string;
  a: string | null;
  b: string | null;
  status: DiffStatus;
  /** Diferença natural entre ambientes ou nós (IP, nome do servidor, banco, usuário). */
  expected: boolean;
};

export type DiffSection = { id: string; title: string; rows: DiffRow[] };

const IPV4 = /\b\d{1,3}(?:\.\d{1,3}){3}\b/g;
const IPV6 = /\b(?:[0-9a-f]{1,4}:){2,7}[0-9a-f]{0,4}(?:%[\w.]+)?/gi;

/** Valores iguais depois de trocar IPs por um marcador: a diferença é só de endereço. */
function onlyAddressDiffers(a: string, b: string): boolean {
  const n = (s: string) => s.replace(IPV6, "<ip>").replace(IPV4, "<ip>");
  return a !== b && n(a) === n(b);
}

/** Propriedades que variam por natureza entre nós/ambientes. */
const NATURAL_PROPS = /^(FLUIG_URL|NETWORK_IP_ADDRESSES|jboss\.bind\.address.*|jboss\.node\.name|.*\.address|.*_ADDRESS.*|.*\.host(name)?|FLUIG_HOST.*)$/i;

function row(key: string, label: string, a: string | null | undefined, b: string | null | undefined, expected = false): DiffRow {
  const va = a ?? null;
  const vb = b ?? null;
  const status: DiffStatus = va === vb ? "igual" : va === null ? "so-b" : vb === null ? "so-a" : "diferente";
  return { key, label, a: va, b: vb, status, expected: status !== "igual" && (expected || (va !== null && vb !== null && onlyAddressDiffers(va, vb))) };
}

const str = (v: unknown) => (v === null || v === undefined ? null : String(v));

/** "-Dfile.encoding=utf8" → ["-Dfile.encoding", "utf8"]; "-XX:MaxMetaspaceSize=2g" → ["-XX:MaxMetaspaceSize", "2g"]; "-Xmx8g" → ["-Xmx", "8g"]. */
function optionKey(opt: string): [string, string] {
  const eq = opt.indexOf("=");
  if (eq > 0) return [opt.slice(0, eq), opt.slice(eq + 1)];
  const m = /^(-Xm[sx]|-Xss)(.+)$/.exec(opt);
  if (m) return [m[1], m[2]];
  return [opt, "presente"];
}

/** Junta duas listas por chave, preservando a ordem de A e depois a de B. */
function byKey<T>(a: T[], b: T[], key: (x: T) => string): [string, T | undefined, T | undefined][] {
  const ma = new Map(a.map((x) => [key(x), x]));
  const mb = new Map(b.map((x) => [key(x), x]));
  const keys = [...new Set([...ma.keys(), ...mb.keys()])];
  return keys.map((k) => [k, ma.get(k), mb.get(k)]);
}

export function compareConfigs(a: ParsedConfig, b: ParsedConfig): DiffSection[] {
  const fa = a.facts;
  const fb = b.facts;
  const sections: DiffSection[] = [];

  // Servidor e memória
  const jvm: DiffRow[] = [
    row("server", "Nome do servidor", fa?.serverName, fb?.serverName, true),
    row("heap-max", "Memória máxima", fa?.heapMax ?? a.jvm?.xmx, fb?.heapMax ?? b.jvm?.xmx),
    row("heap-initial", "Memória inicial", fa?.heapInitial ?? a.jvm?.xms, fb?.heapInitial ?? b.jvm?.xms),
    row("metaspace", "Metaspace máximo", fa?.maxMetaspace ?? a.jvm?.maxMetaspace, fb?.maxMetaspace ?? b.jvm?.maxMetaspace),
  ];
  const optsA = (fa?.jvmOptions ?? []).map(optionKey);
  const optsB = (fb?.jvmOptions ?? []).map(optionKey);
  for (const [k, oa, ob] of byKey(optsA, optsB, (o) => o[0])) {
    if (/^-Xm[sx]$|^-XX:MaxMetaspaceSize$/.test(k)) continue; // já nas linhas de memória
    jvm.push(row(`opt:${k}`, k, oa?.[1], ob?.[1]));
  }
  sections.push({ id: "jvm", title: "Servidor e memória da JVM", rows: jvm });

  // Datasources
  const ds: DiffRow[] = [];
  for (const [name, da, db] of byKey(a.datasources, b.datasources, (d) => d.poolName || d.jndi)) {
    if (!da || !db) {
      ds.push(row(`ds:${name}`, `Datasource ${name}`, da ? "presente" : null, db ? "presente" : null));
      continue;
    }
    const ja = describeJdbc(da.connectionUrl);
    const jb = describeJdbc(db.connectionUrl);
    ds.push(
      row(`ds:${name}:pool`, `${name} · pool mín./máx.`, `${da.minPoolSize ?? "?"} / ${da.maxPoolSize ?? "?"}`, `${db.minPoolSize ?? "?"} / ${db.maxPoolSize ?? "?"}`),
      row(`ds:${name}:engine`, `${name} · banco`, ja.engine ?? da.driver, jb.engine ?? db.driver),
      row(`ds:${name}:host`, `${name} · servidor / base`, `${ja.host ?? da.connectionUrl}${ja.database ? ` / ${ja.database}` : ""}`, `${jb.host ?? db.connectionUrl}${jb.database ? ` / ${jb.database}` : ""}`, true),
      row(`ds:${name}:user`, `${name} · usuário`, da.userName, db.userName, true),
      row(`ds:${name}:params`, `${name} · parâmetros da URL`, urlParams(da.connectionUrl), urlParams(db.connectionUrl)),
      row(`ds:${name}:flags`, `${name} · opções`, dsFlags(da), dsFlags(db)),
    );
  }
  sections.push({ id: "datasources", title: "Datasources", rows: ds });

  // Desempenho
  const perf: DiffRow[] = [
    row("tx-timeout", "Tempo de transação (s)", str(fa?.transactionTimeout), str(fb?.transactionTimeout)),
  ];
  for (const [name, pa, pb] of byKey(fa?.ejbPools ?? [], fb?.ejbPools ?? [], (p) => p.name)) {
    perf.push(row(`ejb:${name}`, `Fila ${name}`, str(pa?.maxPoolSize), str(pb?.maxPoolSize)));
  }
  sections.push({ id: "desempenho", title: "Filas e transações", rows: perf });

  // HTTP / HTTPS / integrações
  const net: DiffRow[] = [];
  for (const [name, la, lb] of byKey(fa?.httpListeners ?? [], fb?.httpListeners ?? [], (l) => l.name)) {
    net.push(
      row(`http:${name}:post`, `http-listener ${name} · max-post-size`, la ? str(la.maxPostSize) ?? "padrão" : null, lb ? str(lb.maxPostSize) ?? "padrão" : null),
      row(`http:${name}:paf`, `http-listener ${name} · proxy-address-forwarding`, la ? String(la.proxyAddressForwarding) : null, lb ? String(lb.proxyAddressForwarding) : null),
    );
  }
  for (const [name, la, lb] of byKey(fa?.httpsListeners ?? [], fb?.httpsListeners ?? [], (l) => l.name)) {
    net.push(
      row(`https:${name}`, `https-listener ${name}`, la ? "presente" : null, lb ? "presente" : null),
      row(`https:${name}:protocols`, `https-listener ${name} · protocolos`, la ? la.enabledProtocols ?? "padrão" : null, lb ? lb.enabledProtocols ?? "padrão" : null),
      row(`https:${name}:post`, `https-listener ${name} · max-post-size`, la ? str(la.maxPostSize) ?? "padrão" : null, lb ? str(lb.maxPostSize) ?? "padrão" : null),
    );
  }
  net.push(row("wsdl-host", "wsdl-host", fa?.wsdlHost, fb?.wsdlHost), row("cors", "CORS (Allow-Origin)", fa?.corsAllowOrigin, fb?.corsAllowOrigin));
  for (const [name, ia, ib] of byKey(fa?.interfaces ?? [], fb?.interfaces ?? [], (i) => i.name)) {
    net.push(row(`iface:${name}`, `Interface ${name}`, ia ? ia.address ?? "definida" : null, ib ? ib.address ?? "definida" : null));
  }
  for (const [name, pa, pb] of byKey(fa?.socketBindings ?? [], fb?.socketBindings ?? [], (b) => b.name)) {
    net.push(row(`port:${name}`, `Porta ${name}`, pa ? pa.port ?? "sem porta" : null, pb ? pb.port ?? "sem porta" : null));
  }
  for (const [name, oa, ob] of byKey(fa?.outboundBindings ?? [], fb?.outboundBindings ?? [], (b) => b.name)) {
    net.push(row(`out:${name}`, `Destino externo ${name}`, oa ? oa.destination ?? "definido" : null, ob ? ob.destination ?? "definido" : null));
  }
  sections.push({ id: "rede", title: "Rede, portas, HTTP e integrações", rows: net });

  // Logs
  const logs: DiffRow[] = [row("root", "Nível do log raiz", a.rootLoggerLevel, b.rootLoggerLevel)];
  for (const [name, ha, hb] of byKey(fa?.logHandlers ?? [], fb?.logHandlers ?? [], (h) => h.name)) {
    logs.push(row(`handler:${name}`, `Handler ${name}`, ha ? handlerText(ha) : null, hb ? handlerText(hb) : null));
  }
  for (const [cat, la, lb] of byKey(a.loggers, b.loggers, (l) => l.category)) {
    logs.push(row(`logger:${cat}`, `Logger ${cat}`, la?.level, lb?.level));
  }
  sections.push({ id: "logs", title: "Logs", rows: logs });

  // Propriedades do sistema
  const props: DiffRow[] = [];
  for (const [name, pa, pb] of byKey(fa?.systemProperties ?? [], fb?.systemProperties ?? [], (p) => p.name)) {
    props.push(row(`prop:${name}`, name, pa?.value, pb?.value, NATURAL_PROPS.test(name)));
  }
  sections.push({ id: "propriedades", title: "Propriedades do sistema", rows: props });

  // Linhas sem valor nos dois lados não informam nada.
  return sections
    .map((s) => ({ ...s, rows: s.rows.filter((r) => r.a !== null || r.b !== null) }))
    .filter((s) => s.rows.length > 0);
}

function urlParams(url: string): string | null {
  const q = /[?;](.*)$/.exec(url)?.[1];
  if (!q) return null;
  return q
    .split(/[&;]/)
    .filter((p) => p && !/^(databaseName|database)=/i.test(p))
    .sort()
    .join("&") || null;
}

function dsFlags(d: ParsedConfig["datasources"][number]): string {
  return [d.enabled ? "ativo" : "desativado", d.jta ? "JTA" : null, d.hasValidation === false ? "sem validação" : null, d.securityDomain ? "senha encriptada" : null]
    .filter(Boolean)
    .join(", ");
}

function handlerText(h: NonNullable<ParsedConfig["facts"]>["logHandlers"][number]): string {
  const rot = h.rotation === "size" ? `por tamanho ${h.rotateSize ?? "?"} × ${h.maxBackupIndex ?? "?"}` : `por período ${h.suffix ?? ""}`.trim();
  return [h.enabled ? null : "desativado", rot, h.level].filter(Boolean).join(" · ");
}

/** Resumo para o placar da comparação. */
export function diffSummary(sections: DiffSection[]) {
  const rows = sections.flatMap((s) => s.rows);
  const changed = rows.filter((r) => r.status !== "igual");
  return {
    total: rows.length,
    equal: rows.length - changed.length,
    different: changed.filter((r) => !r.expected && r.status === "diferente").length,
    onlyA: changed.filter((r) => !r.expected && r.status === "so-a").length,
    onlyB: changed.filter((r) => !r.expected && r.status === "so-b").length,
    expected: changed.filter((r) => r.expected).length,
  };
}

// ---------------------------------------------------------------------------------------------
// Diferença de texto

export type LineOp = { kind: "igual" | "removida" | "adicionada"; a: number | null; b: number | null; text: string };
/** `contextA`/`contextB`: elemento onde o trecho está em cada arquivo (ex.: "datasource FluigDS"). */
export type DiffHunk = { lines: LineOp[]; contextA?: string | null; contextB?: string | null };

/** Normaliza para comparar: sem \r, sem espaço nas pontas e sem linhas vazias (o Fluig grava muitas). */
export function normalizeLines(text: string): { text: string; line: number }[] {
  const out: { text: string; line: number }[] = [];
  text
    .replace(/\r/g, "")
    .split("\n")
    .forEach((raw, i) => {
      // Declaração XML colada na raiz (<?xml ...?><domain>): duas linhas, como no arquivo formatado.
      const parts = raw.trim().replace(/^(<\?xml[^>]*\?>)\s*(?=<)/, "$1\n").split("\n");
      for (const p of parts) if (p.trim()) out.push({ text: p.trim(), line: i + 1 });
    });
  return out;
}

/** Limite do produto n×m da tabela LCS (memória ~4 bytes por célula). */
const MAX_CELLS = 30_000_000;

/**
 * Diferença linha a linha (LCS), em trechos com `context` linhas iguais ao redor.
 * null quando os arquivos são grandes demais para comparar no navegador.
 */
export function diffLines(textA: string, textB: string, context = 3): DiffHunk[] | null {
  const A = normalizeLines(textA);
  const B = normalizeLines(textB);
  // Tira o começo e o fim iguais antes da tabela: reduz muito o custo em arquivos parecidos.
  let start = 0;
  while (start < A.length && start < B.length && A[start].text === B[start].text) start++;
  let endA = A.length;
  let endB = B.length;
  while (endA > start && endB > start && A[endA - 1].text === B[endB - 1].text) {
    endA--;
    endB--;
  }
  const n = endA - start;
  const m = endB - start;
  if (n * m > MAX_CELLS) return null;

  // dp[i][j] = LCS de A[start+i..] e B[start+j..]
  const W = m + 1;
  const dp = new Int32Array((n + 1) * W);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i * W + j] = A[start + i].text === B[start + j].text ? dp[(i + 1) * W + j + 1] + 1 : Math.max(dp[(i + 1) * W + j], dp[i * W + j + 1]);
    }
  }
  const ops: LineOp[] = [];
  for (let k = 0; k < start; k++) ops.push({ kind: "igual", a: A[k].line, b: B[k].line, text: A[k].text });
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && A[start + i].text === B[start + j].text) {
      ops.push({ kind: "igual", a: A[start + i].line, b: B[start + j].line, text: A[start + i].text });
      i++;
      j++;
    } else if (i < n && (j >= m || dp[(i + 1) * W + j] >= dp[i * W + j + 1])) {
      // Desempate: a removida vem antes da adicionada (como no diff tradicional).
      ops.push({ kind: "removida", a: A[start + i].line, b: null, text: A[start + i].text });
      i++;
    } else {
      ops.push({ kind: "adicionada", a: null, b: B[start + j].line, text: B[start + j].text });
      j++;
    }
  }
  for (let k = 0; k < A.length - endA; k++) ops.push({ kind: "igual", a: A[endA + k].line, b: B[endB + k].line, text: A[endA + k].text });

  // Elemento "dono" de cada linha: a última abertura com nome antes dela (datasource, logger, handler...).
  const ownerA = owners(A.map((l) => l.text));
  const ownerB = owners(B.map((l) => l.text));
  const idxA = new Map(A.map((l, k) => [l.line, k]));
  const idxB = new Map(B.map((l, k) => [l.line, k]));
  // Contexto de cada lado: o dono da primeira linha alterada daquele lado; se o lado não mudou
  // nada no trecho, o dono da linha igual que antecede a primeira mudança.
  const withContext = (lines: LineOp[]): DiffHunk => {
    const firstChange = lines.findIndex((l) => l.kind !== "igual");
    const side = (kind: "removida" | "adicionada", key: "a" | "b") => {
      const changed = lines.find((l) => l.kind === kind)?.[key];
      if (changed != null) return changed;
      return [...lines.slice(0, Math.max(0, firstChange))].reverse().find((l) => l[key] !== null)?.[key] ?? null;
    };
    const la = side("removida", "a");
    const lb = side("adicionada", "b");
    return {
      lines,
      contextA: la !== null ? ownerA[idxA.get(la) ?? -1] ?? null : null,
      contextB: lb !== null ? ownerB[idxB.get(lb) ?? -1] ?? null : null,
    };
  };

  // Agrupa em trechos: cada mudança com até `context` linhas iguais antes e depois.
  const hunks: DiffHunk[] = [];
  let current: LineOp[] | null = null;
  let lastChange = -Infinity;
  for (let k = 0; k < ops.length; k++) {
    if (ops[k].kind !== "igual") {
      if (!current || k - lastChange > context * 2) {
        if (current) {
          current.push(...ops.slice(lastChange + 1, lastChange + 1 + context));
          hunks.push(withContext(current));
        }
        current = ops.slice(Math.max(0, k - context), k);
      } else {
        current.push(...ops.slice(lastChange + 1, k));
      }
      current.push(ops[k]);
      lastChange = k;
    }
  }
  if (current) {
    current.push(...ops.slice(lastChange + 1, lastChange + 1 + context));
    hunks.push(withContext(current));
  }
  return hunks;
}

const OWNER_TAGS = /^<(datasource|xa-datasource|logger|periodic-rotating-file-handler|size-rotating-file-handler|console-handler|interface|socket-binding|outbound-socket-binding|server|jvm|property|https-listener|http-listener|strict-max-pool|security-domain|login-module|profile|subsystem)\b([^>]*)>?/;

/** Rótulo do elemento que "contém" cada linha (a abertura nomeada mais recente). Puro. */
function owners(lines: string[]): (string | null)[] {
  let current: string | null = null;
  return lines.map((t) => {
    // Fechamento do elemento: a própria linha ainda é dele; as seguintes, não.
    if (current && new RegExp(`</${current.split(" ")[0]}>\\s*$`).test(t)) {
      const owner = current;
      current = null;
      return owner;
    }
    const m = OWNER_TAGS.exec(t);
    if (m) {
      const attrs = m[2];
      const attr = (n: string) => new RegExp(`(?:^|\\s)${n}="([^"]+)"`).exec(attrs)?.[1];
      const name = attr("pool-name") ?? attr("category") ?? attr("name") ?? attr("code") ?? /xmlns="urn:[^"]*?:([\w-]+):[\d.]+"/.exec(attrs)?.[1] ?? null;
      const label = name ? `${m[1]} ${name}` : m[1];
      // Elemento de uma linha só (<property .../>, <socket-binding .../>): vale só para ela.
      if (/\/>\s*$/.test(t)) return label;
      current = label;
    }
    return current;
  });
}
