/*
 * Baixa páginas específicas do TDN (e as páginas filhas delas) num .zip, para importar no Fluig Hubble.
 * Serve para espaços fora do "fluig" (ex.: TF), que a varredura do espaço não cobre.
 *
 * Uso: abra no navegador uma das páginas de INICIO (ex.: https://tdn.totvs.com/display/TF/HotFix),
 * passe pela verificação normal, abra o console (F12), cole este arquivo e tecle Enter.
 * Depois extraia o zip em documentos/ e rode: npm run ingest -- --source=tdn
 *
 * Segue:
 *   - as listas de páginas filhas (seção "Páginas filhas" e macro de filhas), em qualquer nível;
 *   - os links do conteúdo só a partir das páginas de INICIO, e só para o mesmo espaço.
 * Não contorna nada: vai devagar e para se o TDN pedir verificação.
 */
(async () => {
  // ---------------------------------------------------------------- configuração
  const INICIO = [
    "https://tdn.totvs.com/display/TF/HotFix",
    "https://tdn.totvs.com/display/TF/SQLs+para+banco+de+dados+-+Fluig",
  ];
  /**
   * Páginas pelo título exato (espaço ESPACO). As filhas do HotFix não vêm no HTML da página
   * (a árvore lateral é montada por JavaScript), então elas são pedidas pelo título.
   */
  const ESPACO = "TF";
  const TITULOS = [
    "Acesso do fluig via navegador mobile",
    "Ajuste campo aprovado em avaliações já executadas",
    "Ajuste campo aprovado e pontuação em avaliações já executadas mas não finalizadas",
    "Ajuste Campos Adicionais",
    "Alterar login de usuário recém criado",
    "Atualização IDP Identity",
    "Atualização para habilitar as páginas do LMS na empresa",
    "Atualizar data de conclusão de aplicação de avaliação",
    "Correção de erros de Collation em bases MS SQL Server",
    "Correções das configurações do local de Instalação",
    "Corrige inconsistência na herança de segurança de registros de formulários",
    "Criar registro de tentativa para um item de tópico",
    "Efetua reset do password e atualiza o e-mail do wcmadmin",
    "Habilitar o Fluig Connect",
    'Inclusão do papel "user" para os usuários que não constam nesse papel',
    "Recalcular nota de aplicação de avaliação",
    "Recria a página de Configurar Notificações",
    "Recria a permissão da widget de Login (Login Social)",
    "Remover IDP IDs de usuários de um Tenant",
    "Visualizar documento .dwg na plataforma após migração ECM",
  ];
  /** Também consulta a árvore de páginas (filhas) de cada página baixada. */
  const USAR_ARVORE = true;
  /** Também segue os links do conteúdo das páginas de INICIO (além das filhas). */
  const SEGUIR_LINKS_DO_CONTEUDO = true;
  /** Teto de páginas por execução. */
  const MAXIMO = 300;
  /** Pausa entre requisições (ms). */
  const PAUSA_MS = 400;

  // ---------------------------------------------------------------- utilitários
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const log = (...a) => console.log("%c[TDN páginas]", "color:#00a2e8;font-weight:bold", ...a);
  const parser = new DOMParser();
  // O TDN substitui o URL global por uma versão sem createObjectURL: usa um limpo, de um iframe.
  const CleanURL = (() => {
    if (typeof URL === "function" && typeof URL.createObjectURL === "function") return URL;
    const frame = document.createElement("iframe");
    frame.style.display = "none";
    document.body.appendChild(frame);
    return frame.contentWindow.URL;
  })();
  if (!/tdn\.totvs\.com$/i.test(location.hostname)) throw new Error("Abra uma página do TDN antes de rodar o script.");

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
  const fileName = (title, id) => `${title.replace(/[\\/:*?"<>|]+/g, "_").replace(/\s+/g, " ").trim().slice(0, 150)} [${id}].html`;
  const absolute = (href, base) => new CleanURL(href, base).href.replace(/#.*$/, "");

  /** ZIP sem compressão ("stored"). */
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
      local.setUint16(6, 0x0800, true);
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

  // ---------------------------------------------------------------- coleta
  const enc = new TextEncoder();
  const byTitle = (t) => `${location.origin}/pages/viewpage.action?spaceKey=${encodeURIComponent(ESPACO)}&title=${encodeURIComponent(t)}`;
  const queue = [...INICIO.map((url) => ({ url, start: true })), ...TITULOS.map((t) => ({ url: byTitle(t), start: false, titulo: t }))];
  const seenUrls = new Set();
  const seenIds = new Set();
  const files = [];
  const falhas = [];
  const anexos = [];
  let seguidas = 0;
  while (queue.length > 0 && files.length < MAXIMO) {
    const { url, start, titulo } = queue.shift();
    if (seenUrls.has(url)) continue;
    seenUrls.add(url);
    try {
      const html = await getHtml(url);
      const doc = parser.parseFromString(html, "text/html");
      const id = doc.querySelector('meta[name="ajs-page-id"]')?.content;
      const space = doc.querySelector('meta[name="ajs-space-key"]')?.content ?? "";
      if (!id || !doc.getElementById("main-content")) throw new Error("a resposta não é uma página do TDN");
      seguidas = 0;
      if (seenIds.has(id)) continue;
      seenIds.add(id);
      const title = doc.querySelector('meta[name="ajs-page-title"]')?.content || doc.title.replace(/\s*-\s*[^-]+-\s*TDN\s*$/i, "");
      files.push({ name: fileName(title, id), data: enc.encode(html) });
      log(`${files.length}. ${title} [${id}]`);
      // Anexos (.sql, .zip...) não entram no zip: só avisa, para baixar à mão se precisar.
      for (const a of doc.querySelectorAll('#main-content a[href*="/download/attachments/"]')) anexos.push({ pagina: title, anexo: a.textContent.trim() || a.getAttribute("href") });
      const sameSpace = (href) => {
        const m = /\/display\/(?:public\/)?([^/]+)\//.exec(href);
        return /viewpage\.action\?pageId=\d+/.test(href) || (m && m[1].toLowerCase() === space.toLowerCase());
      };
      const childLinks = [...doc.querySelectorAll("#children-section a[href], .childpages-macro a[href], ul.childpages a[href], .plugin_pagetree a[href]")];
      if (USAR_ARVORE) {
        try {
          const treeUrl = `/plugins/pagetree/naturalchildren.action?decorator=none&excerpt=false&sort=position&reverse=false&disableLinks=false&expandCurrent=false&hasRoot=false&pageId=${id}&treeId=0&startDepth=0&mobile=false`;
          const tree = parser.parseFromString(await getHtml(treeUrl), "text/html");
          childLinks.push(...tree.querySelectorAll("a[href]"));
          await sleep(PAUSA_MS);
        } catch (e) {
          log(`árvore de "${title}" indisponível (${e.message}); seguindo sem ela.`);
        }
      }
      const contentLinks = start && SEGUIR_LINKS_DO_CONTEUDO ? doc.querySelectorAll("#main-content a[href]") : [];
      for (const a of [...childLinks, ...contentLinks]) {
        const href = a.getAttribute("href") ?? "";
        if (!href || href.startsWith("#") || /\/download\/|\/label\/|action\?.*(edit|diff|history)/i.test(href)) continue;
        if (!sameSpace(href)) continue;
        const abs = absolute(href, url);
        if (!/^https:\/\/tdn\.totvs\.com\//.test(abs) || seenUrls.has(abs)) continue;
        queue.push({ url: abs, start: false });
      }
    } catch (e) {
      falhas.push({ pagina: titulo ?? url, erro: String(e.message ?? e) });
      // Página não encontrada (título diferente) não indica bloqueio; só 403/429/desafio contam.
      const bloqueio = /verificação|HTTP (403|429)/.test(String(e.message ?? e));
      if (bloqueio && ++seguidas >= 3) {
        log("3 falhas seguidas: o TDN provavelmente pediu verificação. Parando; recarregue a página e rode de novo.");
        break;
      }
    }
    await sleep(PAUSA_MS);
  }
  if (files.length > 0) await download("tdn-paginas-tf.zip", zip(files));
  log(`${files.length} páginas no zip, ${falhas.length} falhas${queue.length ? `, ${queue.length} na fila (teto MAXIMO atingido)` : ""}.`);
  log("Extraia o zip em documentos/ e rode: npm run ingest -- --source=tdn");
  if (falhas.length) console.table(falhas);
  if (anexos.length) {
    log(`${anexos.length} anexos citados nas páginas (não baixados):`);
    console.table(anexos);
  }
})().catch((e) => console.error("[TDN páginas]", e));
