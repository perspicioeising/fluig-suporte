/**
 * Gera os widgets React do Fluig Hubble para o Fluig (um .war por widget em fluig/dist):
 *  - empacota fluig/widgets/<nome>/entry.tsx com os mesmos componentes da web; as server actions do
 *    Fluig Hubble são trocadas pelos adaptadores de fluig/adapters (mesmos nomes e contratos), next/link
 *    por um link comum e server-only por um módulo vazio;
 *  - compila o Tailwind do Fluig Hubble (src/app/globals.css) para dentro do Shadow DOM do widget:
 *    rem vira px (o Bootstrap do Fluig muda o font-size do <html>), :root vira :host e as regras
 *    @property vão à parte (só valem no documento);
 *  - gera application.info, view.ftl, edit.ftl, traduções, a cola SuperWidget e o WEB-INF.
 * O pacote React é carregado pela cola com <script> do contexto do widget, fora da lista de recursos
 * do application.info, então o FreeMarker do Fluig não o interpreta. A cola (ES5) é conferida.
 * Uso: npm run build:fluig-widgets
 */
import { build } from "esbuild";
import { zipSync, strToU8 } from "fflate";
import { compile, optimize } from "@tailwindcss/node";
import { Scanner } from "@tailwindcss/oxide";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const ROOT = process.cwd();
const DIST = join(ROOT, "fluig/dist");
const HUBBLE_URL = (process.env.HUBBLE_URL ?? "https://www.fluighubble.com.br").replace(/\/$/, "");

const WIDGETS = [
  {
    name: "datasets",
    code: "hubble_datasets",
    object: "HubbleDatasets",
    title: "Fluig Hubble · Datasets",
    description: "Inventário, Raio-X (alertas e documentação oficial), código, histórico, explicação com IA e consulta dos datasets. Só administradores.",
    edit: "Fluig Hubble · Datasets: inventário, Raio-X e consulta dos datasets. Só administradores; a explicação com IA usa o serviço hubble e o dataset dsHubble.",
  },
  {
    name: "hubble",
    code: "hubble_app",
    object: "HubbleApp",
    title: "Fluig Hubble · Análises",
    description: "Análise de logs (explorador, busca no arquivo inteiro, configurações, diagnóstico e assistente), datasets e monitoramento do Fluig Hubble. Só administradores.",
    edit: "Fluig Hubble · Análises: logs, configurações, diagnóstico, datasets e monitoramento. Só administradores; a IA e o monitoramento usam o serviço hubble e o dataset dsHubble.",
    // A análise do log roda em Web Workers (mesma origem do portal: o worker vai no .war).
    worker: true,
  },
  {
    name: "monitor",
    code: "hubble_monitor",
    object: "HubbleMonitor",
    title: "Fluig Hubble · Monitoramento",
    description: "Painel do Monitoramento do Fluig Hubble (saúde, recursos, banco, licenças, artefatos e linha do tempo). Só administradores veem.",
    edit: "Fluig Hubble · Monitoramento: o painel do Monitoramento do Fluig Hubble. Usuários que não são administradores não veem o widget. Usa o serviço hubble e o dataset dsHubble.",
  },
];

// ---------- CSS ----------

const rem = (text) => text.replace(/(-?\d*\.?\d+)rem\b/g, (_, n) => `${+(Number(n) * 16).toFixed(3)}px`);

/**
 * rem → px só nos valores e nas condições de @media/@container. Seletores ficam intactos: as classes
 * com valor arbitrário (ex.: max-h-[34rem]) precisam continuar com o mesmo nome do HTML.
 */
function remToPx(css) {
  let out = "";
  let start = 0;
  let quote = null;
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === "\\") i++;
    else if (c === "{" || c === "}" || c === ";") {
      const chunk = css.slice(start, i);
      // Antes de "{": seletor (intacto) ou prelúdio de at-rule (converte). Antes de "}"/";": declarações.
      const isSelector = c === "{" && !chunk.trimStart().startsWith("@");
      out += (isSelector ? chunk : rem(chunk)) + c;
      start = i + 1;
    }
  }
  return out + rem(css.slice(start));
}

async function buildCss() {
  const base = join(ROOT, "src/app");
  const input = readFileSync(join(base, "globals.css"), "utf8").replace('@import "tailwindcss";', '@import "tailwindcss" source(none);');
  const compiler = await compile(input, { base, onDependency: () => {} });
  const scanner = new Scanner({
    sources: [
      { base: join(ROOT, "src"), pattern: "**/*.{ts,tsx}", negated: false },
      { base: join(ROOT, "fluig/runtime"), pattern: "**/*.{ts,tsx}", negated: false },
      { base: join(ROOT, "fluig/widgets"), pattern: "**/*.{ts,tsx}", negated: false },
    ],
  });
  let css = optimize(compiler.build(scanner.scan()), { minify: true }).code;

  const properties = [];
  css = css.replace(/@property\s+[^{]+\{[^}]*\}/g, (rule) => {
    properties.push(rule);
    return "";
  });
  css = remToPx(css)
    .replace(/:root\[data-theme=(["']?)light\1\]/g, '[data-theme="light"]')
    .replace(/:root/g, ":host");
  // O <body> do Fluig Hubble dá fundo, cor e fonte; no widget, a raiz montada no Shadow DOM.
  css += ".hubble-root{font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;font-size:16px;line-height:1.5;text-align:left}";
  // Fluig no modo escuro: fundos, cartões, bordas e textos com os cinzas do Style Guide do portal
  // (variáveis --fs-color-*, herdadas da página pelo Shadow DOM) e os botões principais no roxo do
  // portal. Destaques, gravidades e gráficos continuam os do Fluig Hubble. Valores de reserva: os do 2.0.
  css +=
    ".hubble-root[data-theme=dark][data-portal=fluig]{" +
    "--background:transparent;" +
    "--surface:var(--fs-color-neutral-light-10,#2b2b2b);" +
    "--surface-2:var(--fs-color-neutral-light-20,#3b3b3b);" +
    "--border:var(--fs-color-neutral-light-20,#3b3b3b);" +
    "--foreground:var(--fs-color-neutral-dark-90,#eeeeee);" +
    "--muted:var(--fs-color-neutral-dark-70,#c1c1c1);" +
    "--primary:var(--fs-color-brand-01-dark,#9a4fc9);" +
    "--primary-foreground:#ffffff;" +
    // Destaque (links, abas, foco, gráficos) no roxo claro do Fluig Hubble no lugar do ciano; o ciano passa
    // a ser a 2ª série dos gráficos (nós do cluster continuam com cores distintas).
    "--accent:#b98cff;" +
    "--accent-foreground:#1a1424;" +
    "--chart-1:#b98cff;" +
    "--chart-2:#3fd8f5}";
  return { css, properties: properties.join("") };
}

// ---------- JS ----------

/** Módulo do Fluig Hubble (sem extensão) → adaptador do widget, com os mesmos nomes e contratos. */
const SWAP = new Map(
  [
    ["src/modules/inspector/actions", "fluig/adapters/inspector-actions.ts"],
    ["src/modules/inspector/dataset-scan-actions", "fluig/adapters/dataset-scan-actions.ts"],
    ["src/modules/monitoring/actions", "fluig/adapters/monitoring-actions.ts"],
    ["src/modules/assistant/actions", "fluig/adapters/assistant-actions.ts"],
    ["src/modules/support/server-log-client", "fluig/adapters/server-log-client.ts"],
    ["src/modules/environments/components/environment-context", "fluig/adapters/environment-context.tsx"],
    ["src/modules/feedback/components/feedback-buttons", "fluig/adapters/feedback-buttons.tsx"],
  ].map(([from, to]) => [join(ROOT, from), join(ROOT, to)]),
);
const SWAP_FILTER = /(^|\/)(actions|dataset-scan-actions|server-log-client|environment-context|feedback-buttons)$/;

const fluigPlugin = {
  name: "hubble-fluig",
  setup(b) {
    b.onResolve({ filter: /^server-only$/ }, () => ({ path: "server-only", namespace: "empty" }));
    b.onLoad({ filter: /.*/, namespace: "empty" }, () => ({ contents: "", loader: "js" }));
    b.onResolve({ filter: /^next\/link$/ }, () => ({ path: join(ROOT, "fluig/runtime/link.tsx") }));
    b.onResolve({ filter: /^next\// }, (a) => ({ errors: [{ text: `${a.path} não existe no widget (importado por ${a.importer}). Crie um adaptador.` }] }));
    b.onResolve({ filter: SWAP_FILTER }, (a) => {
      const abs = a.path.startsWith("@/") ? join(ROOT, "src", a.path.slice(2)) : resolve(dirname(a.importer), a.path);
      const to = SWAP.get(abs);
      // O próprio adaptador pode reaproveitar o módulo original (ex.: descompactar o log).
      return to && to !== a.importer ? { path: to } : undefined;
    });
    // Nenhuma server action pode sobrar no pacote: ela tentaria chamar o servidor do Next.
    b.onLoad({ filter: /[\\/]src[\\/].*\.tsx?$/ }, (a) => {
      const text = readFileSync(a.path, "utf8");
      if (/^\s*["']use server["']/.test(text)) return { errors: [{ text: `server action no pacote do widget: ${a.path}. Crie um adaptador em fluig/adapters.` }] };
      return undefined;
    });
  },
};

async function buildApp(widget, css) {
  const result = await build({
    entryPoints: [join(ROOT, `fluig/widgets/${widget.name}/entry.tsx`)],
    bundle: true,
    write: false,
    format: "iife",
    globalName: "__hubbleWidget",
    platform: "browser",
    target: ["es2020"],
    jsx: "automatic",
    minify: true,
    legalComments: "none",
    tsconfig: join(ROOT, "tsconfig.json"),
    plugins: [fluigPlugin],
    // fetch("/api/support/...") dos componentes vai pelo dsHubble; o resto segue para o fetch do navegador.
    inject: [join(ROOT, "fluig/runtime/hubble-fetch.ts")],
    define: {
      "process.env.NODE_ENV": '"production"',
      HUBBLE_URL: JSON.stringify(HUBBLE_URL),
      HUBBLE_CSS: JSON.stringify(css.css),
      HUBBLE_CSS_PROPERTIES: JSON.stringify(css.properties),
    },
    // Restos de process.env em dependências (ex.: checagens de ambiente).
    banner: { js: `/* Fluig Hubble: widget ${widget.code} (gerado por scripts/build-fluig-widgets.mjs; não editar). */var process={env:{NODE_ENV:"production"}};` },
    footer: { js: `(window.HubbleWidgets=window.HubbleWidgets||{})[${JSON.stringify(widget.name)}]=__hubbleWidget;` },
  });
  return result.outputFiles[0].text;
}

// ---------- descritores do Fluig ----------

const FREEMARKER = ["${", "[=", "[#", "[@", "<#", "<@", "#{"];

function glue(widget, appFile, workerFile) {
  // ES5 puro: vai na lista de recursos do application.info (passa pelo FreeMarker).
  const js = `/* Fluig Hubble: cola SuperWidget do ${widget.code} (gerado; não editar). */
var ${widget.object} = SuperWidget.extend({
  init: function () {
    var host = this.DOM && this.DOM[0];
    if (!host) return;
    var mount = function () {
      try {
        window.HubbleWidgets[${JSON.stringify(widget.name)}].mount(host);
      } catch (err) {
        host.textContent = "N\\u00e3o foi poss\\u00edvel abrir o Fluig Hubble: " + err;
      }
    };
    if (window.HubbleWidgets && window.HubbleWidgets[${JSON.stringify(widget.name)}]) return mount();
    var base = typeof WCMAPI !== "undefined" && WCMAPI.getServerURL ? WCMAPI.getServerURL() : "";
${workerFile ? `    window.HUBBLE_LOG_WORKER_URL = base + "/${widget.code}/resources/js/${workerFile}";\n` : ""}    var tag = document.createElement("script");
    tag.src = base + "/${widget.code}/resources/js/${appFile}";
    tag.async = true;
    tag.onload = mount;
    tag.onerror = function () { host.textContent = "N\\u00e3o foi poss\\u00edvel carregar o Fluig Hubble (${appFile})."; };
    document.head.appendChild(tag);
  }
});
`;
  const risky = FREEMARKER.filter((s) => js.includes(s));
  if (risky.length) throw new Error(`cola do ${widget.code} contém ${risky.join(" ")}`);
  return js;
}

const ascii = (s) => s.replace(/[^\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);

function descriptors(widget, glueFile) {
  const info = `application.type=widget
application.code=${widget.code}
application.title=${ascii(widget.title)}
application.description=${ascii(widget.description)}
application.category=APPLICATION
application.renderer=freemarker
application.mobileapp=false
application.uiwidget=true
application.fluig.version=1.8.2
simple.deploy=true
view.file=view.ftl
edit.file=edit.ftl
application.resource.js.1=/resources/js/${glueFile}
locale.file.base.name=${widget.code}
developer.code=hubble
developer.name=Fluig Hubble
developer.url=${HUBBLE_URL}
`;
  const div = (inner) =>
    `<div id="${widget.object}_\${instanceId}" class="super-widget wcm-widget-class fluig-style-guide" data-params="${widget.object}.instance()">${inner}</div>\n`;
  const props = `hubble.edit.info=${ascii(widget.edit)}\n`;
  return {
    [`WEB-INF/classes/application.info`]: info,
    [`WEB-INF/classes/view.ftl`]: `<script src="/webdesk/vcXMLRPC.js" type="text/javascript"></script>\n${div("")}`,
    [`WEB-INF/classes/edit.ftl`]: div(`<p class="text-muted">\${i18n.getTranslation('hubble.edit.info')}</p>`),
    [`WEB-INF/classes/${widget.code}.properties`]: props,
    [`WEB-INF/classes/${widget.code}_pt_BR.properties`]: props,
    [`WEB-INF/classes/${widget.code}_en_US.properties`]: props,
    [`WEB-INF/classes/${widget.code}_es.properties`]: props,
    [`WEB-INF/jboss-web.xml`]: `<?xml version="1.0" encoding="UTF-8"?>
<jboss-web>
    <context-root>/${widget.code}</context-root>
    <disable-cross-context>false</disable-cross-context>
</jboss-web>
`,
    [`WEB-INF/web.xml`]: `<?xml version="1.0" encoding="UTF-8"?>
<web-app xmlns="http://java.sun.com/xml/ns/javaee"
     xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
     xsi:schemaLocation="http://java.sun.com/xml/ns/javaee http://java.sun.com/xml/ns/javaee/web-app_3_0.xsd"
     version="3.0">
</web-app>
`,
  };
}

// ---------- principal ----------

const only = process.argv.slice(2);
// Worker da análise de logs (o mesmo do Fluig Hubble), gerado a partir do código atual.
const LOG_WORKER = join(ROOT, "public/workers/hubble-log-worker.js");
execFileSync(process.execPath, [join(ROOT, "scripts/build-log-worker.mjs")], { stdio: "inherit" });
const css = await buildCss();
mkdirSync(DIST, { recursive: true });
// Cópia do CSS para inspeção e prévias locais (fora do .war).
writeFileSync(join(DIST, "hubble_widgets.css"), `${css.properties}\n${css.css}`);

for (const widget of WIDGETS.filter((w) => only.length === 0 || only.includes(w.name))) {
  const app = await buildApp(widget, css);
  // Nome com hash: a cada versão o navegador busca o pacote novo (sem cache antigo).
  const hash = createHash("sha256").update(app).digest("hex").slice(0, 10);
  const appFile = `${widget.code}_app.${hash}.js`;
  const glueFile = `${widget.code}.js`;
  const files = { ...descriptors(widget, glueFile), [`resources/js/${appFile}`]: app };
  let workerFile = null;
  if (widget.worker) {
    const worker = readFileSync(LOG_WORKER, "utf8");
    workerFile = `hubble-log-worker.${createHash("sha256").update(worker).digest("hex").slice(0, 10)}.js`;
    files[`resources/js/${workerFile}`] = worker;
  }
  files[`resources/js/${glueFile}`] = glue(widget, appFile, workerFile);
  const zip = zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])), { level: 9 });
  writeFileSync(join(DIST, `${widget.code}.war`), zip);
  // Cópia do pacote para prévias locais (fora do .war).
  writeFileSync(join(DIST, `${widget.code}_app.js`), app);
  console.log(`ok: fluig/dist/${widget.code}.war (pacote ${(app.length / 1024).toFixed(0)} KB, CSS ${(css.css.length / 1024).toFixed(0)} KB, war ${(zip.length / 1024).toFixed(0)} KB)`);
}
if (!existsSync(join(DIST, "dsHubble.js")) || readFileSync(join(DIST, "dsHubble.js"), "utf8") !== readFileSync(join(ROOT, "fluig/datasets/dsHubble.js"), "utf8")) {
  writeFileSync(join(DIST, "dsHubble.js"), readFileSync(join(ROOT, "fluig/datasets/dsHubble.js")));
}
