/*
 * Varredura do TDN: páginas que ainda não estão na base do Fluig Hubble.
 * Gerado por scripts/tdn-varredura.mjs (não editar as listas de conhecidas à mão).
 * Cole no console do navegador numa aba aberta na página inicial do espaço:
 *   https://tdn.totvs.com/display/public/fluig
 *
 * Usa só páginas HTML que o navegador já abre (a API REST do TDN responde 403):
 *   1. a árvore de páginas da barra lateral, a partir da página inicial (traz o pageId);
 *   2. a lista alfabética do espaço (pega também páginas fora da árvore; compara pelo título).
 */
(async () => {
  // ---------------------------------------------------------------- configuração
  /** "listar": só gera o CSV das páginas novas. "baixar": baixa o HTML das novas num .zip. */
  const MODO = "listar";
  /**
   * No modo "baixar": só estes pageIds ou títulos exatos (vazio = todas as novas).
   * Preenchido pelo gerador com --csv (filtro de versão); pode ser editado à mão.
   */
  const SOMENTE = /*__SOMENTE__*/[];
  /** No modo "baixar": no máximo N páginas por execução (0 = sem limite). */
  const LIMITE = 0;
  /** Pausa entre requisições (ms): devagar de propósito, para não sobrecarregar o TDN. */
  const PAUSA_MS = 400;
  /** Estratégias de listagem (desligue uma se ela falhar ou demorar). */
  const USAR_ARVORE = true;
  const USAR_LISTA_ALFABETICA = true;

  const CONHECIDAS = new Set(/*__CONHECIDAS__*/[]);
  const norm = (t) =>
    String(t ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  const TITULOS = new Set(/*__TITULOS__*/[].map(norm));

  // ---------------------------------------------------------------- utilitários
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const log = (...a) => console.log("%c[varredura TDN]", "color:#00a2e8;font-weight:bold", ...a);
  const parser = new DOMParser();
  // O TDN substitui o URL global por uma versão sem createObjectURL: usa um limpo, de um iframe.
  const CleanURL = (() => {
    if (typeof URL === "function" && typeof URL.createObjectURL === "function") return URL;
    const frame = document.createElement("iframe");
    frame.style.display = "none";
    document.body.appendChild(frame);
    return frame.contentWindow.URL;
  })();

  const space = document.querySelector('meta[name="ajs-space-key"]')?.content || "fluig";
  const homeId = document.querySelector('meta[name="ajs-page-id"]')?.content;
  if (!homeId) throw new Error("Abra uma página do TDN (ex.: https://tdn.totvs.com/display/public/fluig) antes de rodar o script.");

  /** HTML de uma página do TDN; recusa desafio/erro em vez de tratar como conteúdo. */
  async function getHtml(url) {
    const res = await fetch(url, { credentials: "include" });
    const text = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status} em ${url}`);
    if (/cf-challenge|challenge-platform|Just a moment/i.test(text.slice(0, 5000))) throw new Error(`O TDN pediu verificação em ${url}`);
    return text;
  }

  async function download(name, blob) {
    const a = document.createElement("a");
    let objectUrl = null;
    try {
      objectUrl = CleanURL.createObjectURL(blob);
      a.href = objectUrl;
    } catch {
      // Sem createObjectURL: o arquivo vai como data: URL (mais lento, mas funciona).
      a.href = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
    }
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      if (objectUrl) CleanURL.revokeObjectURL(objectUrl);
      a.remove();
    }, 5000);
  }

  const csvCell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const fileName = (title, id) => `${title.replace(/[\\/:*?"<>|]+/g, "_").replace(/\s+/g, " ").trim().slice(0, 150)} [${id}].html`;
  /** Endereço absoluto de um link, resolvido a partir da página onde ele está (não da aba). */
  const absolute = (href, base = location.href) => new CleanURL(href, base).href;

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

  // ---------------------------------------------------------------- páginas encontradas
  /** Chave: pageId quando conhecido; senão o título normalizado. */
  const found = new Map();
  function add(page) {
    const byTitle = [...found.values()].find((p) => norm(p.title) === norm(page.title));
    const existing = (page.id && found.get(page.id)) || byTitle;
    if (existing) {
      existing.id ||= page.id;
      existing.path ||= page.path;
      existing.via = existing.via.includes(page.via) ? existing.via : `${existing.via}+${page.via}`;
      if (page.id && !found.has(page.id)) found.set(page.id, existing);
      return;
    }
    found.set(page.id || `t:${norm(page.title)}`, page);
  }

  // ---------------------------------------------------------------- 1. árvore de páginas
  async function walkTree() {
    let requests = 0;
    const queue = [{ id: homeId, path: "" }];
    const visited = new Set();
    add({ id: homeId, title: document.title.replace(/\s*-\s*TOTVS Fluig\s*-\s*TDN\s*$/i, ""), url: location.href, path: "", via: "árvore" });
    while (queue.length > 0) {
      const { id, path } = queue.shift();
      if (visited.has(id)) continue;
      visited.add(id);
      const url = `/plugins/pagetree/naturalchildren.action?decorator=none&excerpt=false&sort=position&reverse=false&disableLinks=false&expandCurrent=false&hasRoot=false&pageId=${id}&treeId=0&startDepth=0&mobile=false`;
      const html = await getHtml(url);
      const doc = parser.parseFromString(html, "text/html");
      requests++;
      let nodes = 0;
      // Cada nó da árvore: um elemento com o pageId no id (childrenspan123-0) e o link da página.
      for (const holder of doc.querySelectorAll('[id^="childrenspan"], [data-page-id], [data-pageid]')) {
        const childId = /^childrenspan(\d+)/.exec(holder.id)?.[1] ?? holder.getAttribute("data-page-id") ?? holder.getAttribute("data-pageid");
        const a = holder.matches("a[href]") ? holder : holder.querySelector("a[href]");
        if (!childId || !a || childId === id) continue;
        nodes++;
        const title = a.textContent.trim();
        const parentTitle = found.get(id)?.title ?? "";
        const childPath = [path, parentTitle].filter(Boolean).join(" > ");
        add({ id: childId, title, url: absolute(a.getAttribute("href"), location.origin + url), path: childPath, via: "árvore" });
        // Só desce quando o nó tem filhos (o TDN mostra o botão de expandir).
        if (doc.getElementById(`plusminus${childId}-0`) || doc.querySelector(`[id^="plusminus${childId}"]`)) queue.push({ id: childId, path: childPath });
      }
      // Na página inicial sem nenhum nó, mostra o começo da resposta para diagnóstico.
      if (nodes === 0 && id === homeId) {
        log(`árvore: a resposta não trouxe nós no formato esperado (HTTP ok, ${html.length} caracteres). Início da resposta, para análise:`);
        console.log(html.slice(0, 1500));
      }
      if (requests % 20 === 0) log(`árvore: ${requests} consultas, ${found.size} páginas…`);
      await sleep(PAUSA_MS);
    }
    log(`árvore: ${requests} consultas, ${found.size} páginas.`);
  }

  // ---------------------------------------------------------------- 2. lista alfabética
  async function walkAlphabetical() {
    const before = found.size;
    const spaceLink = new RegExp(`/display/(?:public/)?${space}/[^?#]+`, "i");
    const seenUrls = new Set();
    // Endereços sempre absolutos: os links da lista são relativos a /pages/, não à aba aberta.
    let url = `${location.origin}/pages/listpages-alphaview.action?key=${encodeURIComponent(space)}`;
    for (let page = 0; url && page < 1000; page++) {
      const doc = parser.parseFromString(await getHtml(url), "text/html");
      const scope = doc.querySelector("#content, #main-content, main") ?? doc.body;
      let fresh = 0;
      for (const a of scope.querySelectorAll("a[href]")) {
        const href = a.getAttribute("href") ?? "";
        if (a.closest("#breadcrumbs, .breadcrumbs, .pagination, .aui-nav-pagination, #navigation, nav")) continue;
        const byId = /viewpage\.action\?pageId=(\d+)/.exec(href)?.[1];
        if (!byId && !spaceLink.test(href)) continue;
        const abs = absolute(href, url);
        if (seenUrls.has(abs)) continue;
        seenUrls.add(abs);
        const title = a.textContent.trim();
        if (!title) continue;
        fresh++;
        add({ id: byId ?? "", title, url: abs, path: "", via: "lista" });
      }
      // Próxima página da lista (link "Próxima"/"Next"); sem link ou sem nada novo, acabou.
      const next = [...doc.querySelectorAll("a[href]")].find((a) => /^(pr[oó]xim|next|»|›)/i.test(a.textContent.trim()) || /\bnext\b/i.test(a.className));
      url = fresh > 0 && next ? absolute(next.getAttribute("href"), url) : null;
      if ((page + 1) % 10 === 0) log(`lista alfabética: ${page + 1} páginas da lista lidas…`);
      await sleep(PAUSA_MS);
    }
    log(`lista alfabética: ${found.size - before} páginas que a árvore não trouxe.`);
  }

  if (USAR_ARVORE) {
    try {
      await walkTree();
    } catch (e) {
      log(`árvore de páginas falhou (${e.message}). Seguindo com a lista alfabética.`);
    }
  }
  if (USAR_LISTA_ALFABETICA) {
    try {
      await walkAlphabetical();
    } catch (e) {
      log(`lista alfabética falhou (${e.message}).`);
    }
  }
  if (found.size <= 1) throw new Error("Nenhuma estratégia conseguiu listar o espaço. Copie as mensagens acima para análise.");

  const all = [...new Set(found.values())];
  const isKnown = (p) => (p.id && CONHECIDAS.has(p.id)) || TITULOS.has(norm(p.title));
  const novas = all.filter((p) => !isKnown(p));
  log(`${all.length} páginas encontradas, ${all.length - novas.length} já conhecidas, ${novas.length} novas.`);
  console.table(novas.slice(0, 50).map((p) => ({ id: p.id || "(sem id)", titulo: p.title, caminho: p.path, via: p.via })));

  if (MODO === "listar") {
    const csv = ["pageId;titulo;caminho;url;origem", ...novas.map((p) => [p.id, p.title, p.path, p.url, p.via].map(csvCell).join(";"))].join("\r\n");
    await download("tdn-paginas-novas.csv", new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
    log('CSV baixado. Para baixar o HTML, troque MODO para "baixar" (opcional: preencha SOMENTE) e rode de novo.');
    return;
  }

  // ---------------------------------------------------------------- 3. baixar o HTML das novas
  const wanted = new Set(SOMENTE.map((s) => String(s)));
  let fila = novas.filter((p) => wanted.size === 0 || wanted.has(p.id) || wanted.has(p.title));
  if (LIMITE > 0) fila = fila.slice(0, LIMITE);
  const files = [];
  const falhas = [];
  let seguidas = 0;
  const enc = new TextEncoder();
  for (const [i, p] of fila.entries()) {
    try {
      const html = await getHtml(p.id ? `/pages/viewpage.action?pageId=${p.id}` : p.url);
      const id = /name="ajs-page-id" content="(\d+)"/.exec(html)?.[1];
      // Só aceita a página de verdade (com o id e o conteúdo).
      if (!id || !html.includes('id="main-content"')) throw new Error("a resposta não é uma página do TDN");
      if (CONHECIDAS.has(id)) {
        log(`"${p.title}" já está na base (pageId ${id}); ignorada.`);
      } else {
        files.push({ name: fileName(p.title, id), data: enc.encode(html) });
      }
      seguidas = 0;
    } catch (e) {
      falhas.push({ id: p.id, titulo: p.title, erro: String(e.message ?? e) });
      if (++seguidas >= 3) {
        log("3 falhas seguidas: o TDN provavelmente pediu verificação. Parando. Recarregue a página do TDN e rode de novo com SOMENTE das que faltaram.");
        break;
      }
    }
    if ((i + 1) % 10 === 0) log(`${i + 1}/${fila.length} páginas baixadas…`);
    await sleep(PAUSA_MS);
  }
  if (files.length > 0) await download("tdn-paginas-novas.zip", zip(files));
  log(`${files.length} páginas no zip, ${falhas.length} falhas. Extraia o zip em documentos/ e rode: npm run ingest -- --source=tdn`);
  if (falhas.length) console.table(falhas);
})().catch((e) => console.error("[varredura TDN]", e));
