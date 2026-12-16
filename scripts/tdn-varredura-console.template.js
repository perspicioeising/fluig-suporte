/*
 * Varredura do TDN: páginas que ainda não estão na base do Hubble.
 * Gerado por scripts/tdn-varredura.mjs (não editar a lista de conhecidas à mão).
 * Cole no console do navegador numa aba aberta em https://tdn.totvs.com/display/public/fluig
 */
(async () => {
  // ---------------------------------------------------------------- configuração
  /** "listar": só gera o CSV das páginas novas. "baixar": baixa o HTML das novas num .zip. */
  const MODO = "listar";
  /** Espaços do TDN a varrer. */
  const ESPACOS = ["fluig"];
  /** No modo "baixar": só estes pageIds (vazio = todas as novas). Útil depois de revisar o CSV. */
  const SOMENTE_IDS = [];
  /** No modo "baixar": no máximo N páginas por execução (0 = sem limite). */
  const LIMITE = 0;
  /** Pausa entre requisições (ms): devagar de propósito, para não sobrecarregar o TDN. */
  const PAUSA_MS = 400;

  const CONHECIDAS = new Set(/*__CONHECIDAS__*/[]);

  // ---------------------------------------------------------------- utilitários
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const log = (...a) => console.log("%c[varredura TDN]", "color:#00a2e8;font-weight:bold", ...a);

  function download(name, blob) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 2000);
  }

  const csvCell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const fileName = (title, id) => `${title.replace(/[\\/:*?"<>|]+/g, "_").replace(/\s+/g, " ").trim().slice(0, 150)} [${id}].html`;

  /** ZIP sem compressão (formato "stored"), suficiente para juntar os HTML num único download. */
  const CRC = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function zip(files) {
    const enc = new TextEncoder();
    const parts = [];
    const central = [];
    let offset = 0;
    for (const f of files) {
      const name = enc.encode(f.name);
      const data = f.data;
      const crc = crc32(data);
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true);
      local.setUint16(6, 0x0800, true); // nomes em UTF-8
      local.setUint32(14, crc, true);
      local.setUint32(18, data.length, true);
      local.setUint32(22, data.length, true);
      local.setUint16(26, name.length, true);
      parts.push(new Uint8Array(local.buffer), name, data);
      const cd = new DataView(new ArrayBuffer(46));
      cd.setUint32(0, 0x02014b50, true);
      cd.setUint16(4, 20, true);
      cd.setUint16(6, 20, true);
      cd.setUint16(8, 0x0800, true);
      cd.setUint32(16, crc, true);
      cd.setUint32(20, data.length, true);
      cd.setUint32(24, data.length, true);
      cd.setUint16(28, name.length, true);
      cd.setUint32(42, offset, true);
      central.push(new Uint8Array(cd.buffer), name);
      offset += 30 + name.length + data.length;
    }
    const cdSize = central.reduce((a, b) => a + b.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true);
    end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: "application/zip" });
  }

  // ---------------------------------------------------------------- 1. listar o espaço
  async function listSpace(space) {
    const pages = [];
    // Avança pelo que de fato veio: o TDN pode devolver menos de 100 por chamada.
    for (let start = 0; ; ) {
      const res = await fetch(`/rest/api/content?spaceKey=${encodeURIComponent(space)}&type=page&status=current&limit=100&start=${start}&expand=ancestors`, {
        credentials: "include",
        headers: { Accept: "application/json" },
      });
      if (!res.ok) throw new Error(`A API do TDN respondeu ${res.status} ao listar o espaço ${space}. Recarregue a página do TDN e tente de novo.`);
      const json = await res.json();
      for (const p of json.results ?? []) {
        pages.push({
          id: String(p.id),
          title: p.title,
          url: `${location.origin}${p._links?.webui ?? `/pages/viewpage.action?pageId=${p.id}`}`,
          path: (p.ancestors ?? []).map((a) => a.title).join(" > "),
          space,
        });
      }
      log(`${space}: ${pages.length} páginas listadas…`);
      const got = (json.results ?? []).length;
      if (!json._links?.next || got === 0) break;
      start += got;
      await sleep(PAUSA_MS);
    }
    return pages;
  }

  const all = [];
  for (const space of ESPACOS) all.push(...(await listSpace(space)));
  const novas = all.filter((p) => !CONHECIDAS.has(p.id));
  log(`${all.length} páginas no TDN, ${CONHECIDAS.size} já conhecidas, ${novas.length} novas.`);
  console.table(novas.slice(0, 50).map((p) => ({ id: p.id, titulo: p.title, caminho: p.path })));

  if (MODO === "listar") {
    const csv = ["pageId;titulo;caminho;url", ...novas.map((p) => [p.id, p.title, p.path, p.url].map(csvCell).join(";"))].join("\r\n");
    download("tdn-paginas-novas.csv", new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
    log('CSV baixado. Para baixar o HTML, troque MODO para "baixar" (opcional: preencha SOMENTE_IDS) e rode de novo.');
    return;
  }

  // ---------------------------------------------------------------- 2. baixar o HTML das novas
  const wanted = new Set(SOMENTE_IDS.map(String));
  let fila = novas.filter((p) => wanted.size === 0 || wanted.has(p.id));
  if (LIMITE > 0) fila = fila.slice(0, LIMITE);
  const files = [];
  const falhas = [];
  let seguidas = 0;
  const enc = new TextEncoder();
  for (const [i, p] of fila.entries()) {
    try {
      const res = await fetch(`/pages/viewpage.action?pageId=${p.id}`, { credentials: "include" });
      const html = await res.text();
      // Só aceita a página de verdade (com o id e o conteúdo); desafio ou erro não é salvo.
      if (!res.ok || !html.includes(`name="ajs-page-id" content="${p.id}"`) || !html.includes('id="main-content"')) {
        throw new Error(`HTTP ${res.status}: a resposta não é a página do TDN`);
      }
      files.push({ name: fileName(p.title, p.id), data: enc.encode(html) });
      seguidas = 0;
    } catch (e) {
      falhas.push({ id: p.id, titulo: p.title, erro: String(e.message ?? e) });
      if (++seguidas >= 3) {
        log("3 falhas seguidas: o TDN provavelmente pediu verificação. Parando. Recarregue a página do TDN e rode de novo com SOMENTE_IDS das que faltaram.");
        break;
      }
    }
    if ((i + 1) % 10 === 0) log(`${i + 1}/${fila.length} páginas baixadas…`);
    await sleep(PAUSA_MS);
  }
  if (files.length > 0) download("tdn-paginas-novas.zip", zip(files));
  log(`${files.length} páginas no zip, ${falhas.length} falhas. Extraia o zip em documentos/ e rode: npm run ingest -- --source=tdn`);
  if (falhas.length) console.table(falhas);
})().catch((e) => console.error("[varredura TDN]", e));
