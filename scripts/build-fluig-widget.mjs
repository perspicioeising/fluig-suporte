/**
 * Gera o pacote do widget hubble_painel para o Fluig:
 *  1. empacota o analisador de logs do Fluig Hubble (fluig/engine) em resources/js/hubble_log_engine.js;
 *  2. monta fluig/dist/hubble_painel.war (resources -> WEB-INF/classes, webapp -> raiz) e copia o
 *     dataset dsHubble.js para fluig/dist.
 * Uso: npm run build:fluig-widget
 */
import { build } from "esbuild";
import { zipSync } from "fflate";
import { copyFileSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const WIDGET = "fluig/wcm/widget/hubble_painel";
const ENGINE_OUT = `${WIDGET}/src/main/webapp/resources/js/hubble_log_engine.js`;
const DIST = "fluig/dist";

await build({
  entryPoints: ["fluig/engine/hubble-log-engine.ts"],
  bundle: true,
  format: "iife",
  globalName: "HubbleLogEngine",
  platform: "browser",
  target: ["es2020"],
  // O Fluig passa os .js do widget pelo FreeMarker: sem template literals, "${...}" não aparece.
  supported: { "template-literal": false },
  minify: true,
  legalComments: "none",
  tsconfig: "tsconfig.json",
  outfile: ENGINE_OUT,
  banner: { js: "/* Fluig Hubble: analisador de logs (gerado por scripts/build-fluig-widget.mjs; não editar). */" },
});

// Sequências que o FreeMarker interpretaria (interpolação e diretivas nas duas sintaxes).
const engine = readFileSync(ENGINE_OUT, "utf8");
const risky = ["${", "[=", "[#", "[@", "<#", "<@", "#{"].filter((s) => engine.includes(s));
if (risky.length) {
  console.error(`hubble_log_engine.js contém ${risky.join(" ")}: o FreeMarker do Fluig quebraria o arquivo.`);
  process.exit(1);
}

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

const files = {};
const add = (base, prefix) => {
  for (const file of walk(base)) files[`${prefix}${relative(base, file).split("\\").join("/")}`] = readFileSync(file);
};
add(`${WIDGET}/src/main/resources`, "WEB-INF/classes/");
add(`${WIDGET}/src/main/webapp`, "");

mkdirSync(DIST, { recursive: true });
writeFileSync(`${DIST}/hubble_painel.war`, zipSync(files, { level: 9 }));
copyFileSync("fluig/datasets/dsHubble.js", `${DIST}/dsHubble.js`);
console.log(`ok: ${DIST}/hubble_painel.war (${Object.keys(files).length} arquivos), ${DIST}/dsHubble.js, motor ${(engine.length / 1024).toFixed(0)} KB`);
