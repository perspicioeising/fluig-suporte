/**
 * Compila o Web Worker da análise de log (src/modules/support/log-worker.ts) para
 * public/workers/hubble-log-worker.js. O bundler do Next (Turbopack) copia o arquivo do worker
 * sem compilar quando referenciado por new URL(..., import.meta.url), então ele é gerado aqui.
 * Roda sozinho antes de `npm run build` e `npm run dev` (prebuild/predev); o arquivo gerado não
 * vai para o git.
 */
import { build } from "esbuild";

await build({
  entryPoints: ["src/modules/support/log-worker.ts"],
  bundle: true,
  format: "iife",
  platform: "browser",
  target: ["es2022"],
  minify: true,
  legalComments: "none",
  tsconfig: "tsconfig.json",
  outfile: "public/workers/hubble-log-worker.js",
  banner: { js: "/* Fluig Hubble: worker da análise de log (gerado por scripts/build-log-worker.mjs; não editar). */" },
  logLevel: "warning",
});
