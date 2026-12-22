/**
 * Importação da documentação oficial do Fluig para o catálogo.
 *
 * Uso:
 *   npm run ingest -- --source=rest-new|rest-old|sdk|tdn|help|central|kcs|fluig-skills|topics|translate|lynn-kb|all [--dry-run] [--limit=N] [--dir=documentos]
 *   (lynn-kb não entra em "all": copia a base local para a busca semântica no LYNN; rode depois das demais.)
 *
 * --dry-run  baixa e interpreta, mas NÃO grava no banco.
 * --limit=N  (rest-old, sdk) processa só os N primeiros itens.
 * --dir=PATH (tdn) pasta com as páginas do TDN salvas manualmente.
 * --remove-stale (central) remove os artigos sumidos mesmo acima de 20% (mudança de estrutura confirmada).
 */
import { appendFileSync } from "node:fs";
import { ingestCentralHelp } from "./central-help";
import { ingestKcs } from "./kcs";
import { FLUIG_SKILLS_SOURCE, ingestFluigSkills } from "./fluig-skills";
import { backfillTopics, ensureSource, getAdminClient, persistDocuments, persistSource, refreshLexemeStats, removeStaleCentralArticles } from "./lib/db";
import type { ParseResult } from "./lib/types";
import { HELP_SOURCE, ingestHelp } from "./help";
import { ingestRestNew, REST_NEW_SOURCE_SLUG } from "./rest-new";
import { ingestRestOld, REST_OLD_SOURCE_SLUG } from "./rest-old";
import { ingestSdk, SDK_SOURCE } from "./sdk-javadoc";
import { ingestTdnLocal, SOAP_SOURCE_SLUG } from "./tdn-local";
import { syncLynnKb } from "./lynn-kb";
import { translateCatalog } from "./translate";

type Job = {
  key: string;
  label: string;
  /** Fonte dona das entradas (catalog_entries) geradas pelo job. */
  sourceSlug: string;
  run: () => Promise<ParseResult>;
};

function parseArgs(argv: string[]) {
  const args = new Map<string, string>();
  for (const arg of argv) {
    const [k, ...rest] = arg.replace(/^--/, "").split("=");
    args.set(k, rest.length ? rest.join("=") : "true");
  }
  return {
    source: args.get("source") ?? "all",
    dryRun: args.get("dry-run") === "true",
    limit: args.has("limit") ? Number(args.get("limit")) : undefined,
    dir: args.get("dir") ?? "documentos",
    removeStale: args.get("remove-stale") === "true",
  };
}

// Em alguns ambientes (Node sob MINGW64/Git Bash) o stdout quebra quando redirecionado
// para arquivo/pipe ("stdout is not a tty"). Para auditar o resultado da gravação sem
// depender do redirecionamento do shell, espelhamos as linhas-chave num arquivo.
const AUDIT_LOG = process.env.INGEST_AUDIT_LOG;
function report(line: string) {
  console.log(line);
  if (AUDIT_LOG) {
    try {
      appendFileSync(AUDIT_LOG, line + "\n");
    } catch {
      /* ignora falha de auditoria */
    }
  }
}

async function main() {
  const { source, dryRun, limit, dir, removeStale } = parseArgs(process.argv.slice(2));

  const jobs: Job[] = [
    { key: "rest-new", label: "REST novo (api.fluig.com/latest)", sourceSlug: REST_NEW_SOURCE_SLUG, run: ingestRestNew },
    { key: "rest-old", label: "REST antigo (api.fluig.com/old)", sourceSlug: REST_OLD_SOURCE_SLUG, run: () => ingestRestOld(limit) },
    { key: "sdk", label: "SDK (Javadoc em api.fluig.com/old/sdk)", sourceSlug: SDK_SOURCE.slug, run: () => ingestSdk(limit) },
    { key: "help", label: "Guia de uso do aplicativo (src/modules/help)", sourceSlug: HELP_SOURCE.slug, run: async () => ingestHelp() },
    { key: "tdn", label: `SOAP e documentação conceitual (TDN salvo em ${dir})`, sourceSlug: SOAP_SOURCE_SLUG, run: async () => ingestTdnLocal(dir) },
    { key: "central", label: "Central de Atendimento TOTVS (artigos públicos do Fluig)", sourceSlug: "", run: () => ingestCentralHelp(limit) },
    { key: "kcs", label: "Base KCS (LYNN Data/BigQuery): artigos públicos do Fluig que faltam", sourceSlug: "", run: () => ingestKcs(limit) },
    { key: "fluig-skills", label: "Fluig Agent Skills (TOTVS, GitHub, licença MIT)", sourceSlug: FLUIG_SKILLS_SOURCE.slug, run: () => ingestFluigSkills(limit) },
  ];

  if (source === "translate") {
    await translateCatalog(null, { limit, dryRun });
    return;
  }
  if (source === "lynn-kb") {
    await syncLynnKb(null, { limit, dryRun });
    return;
  }
  if (source === "topics") {
    const n = await backfillTopics(getAdminClient());
    console.log(`Assuntos recalculados em ${n} entradas.`);
    return;
  }
  // "all" só inclui o KCS onde a GSA da LYNN Data está configurada (CASES_GSA_KEY_FILE).
  const selected = jobs.filter((j) => (source === "all" && (j.key !== "kcs" || !!process.env.CASES_GSA_KEY_FILE)) || j.key === source);
  if (selected.length === 0) {
    throw new Error(`Fonte desconhecida: "${source}". Use rest-new, rest-old, sdk, tdn, help ou all.`);
  }

  const db = dryRun ? null : getAdminClient();
  if (dryRun) console.log("Modo dry-run: nada será gravado.\n");

  // Trechos gravados nesta execução: a estatística de palavras da busca precisa ser refeita.
  let wroteChunks = false;
  for (const job of selected) {
    console.log(`\n== ${job.label}`);
    const { entries, warnings, sources = [], documents = [] } = await job.run();

    const params = entries.reduce((n, e) => n + e.parameters.length, 0);
    const withExamples = entries.filter((e) => e.examples.length > 0).length;
    const docChunks = documents.reduce((n, d) => n + d.chunks.length, 0);
    console.log(
      `Interpretado: ${entries.length} entradas, ${params} parâmetros, ${withExamples} com exemplos; ` +
        `${documents.length} documentos conceituais (${docChunks} trechos).`,
    );

    if (db) {
      for (const s of sources) await ensureSource(db, s);

      if (entries.length > 0) {
        const stats = await persistSource(
          db,
          job.sourceSlug,
          entries,
          documents.map((d) => d.url),
        );
        // O catálogo também grava trechos (um por entrada) na base da busca.
        wroteChunks = true;
        report(
          `Gravado [${job.key}]: ${stats.entries} entradas, ${stats.parameters} parâmetros, ` +
            `${stats.documents} documentos, ${stats.chunks} trechos; ${stats.removedEntries} obsoletas removidas.`,
        );
      } else if (documents.length === 0) {
        report(`Nada a gravar [${job.key}] (fonte preservada).`);
      }

      if (documents.length > 0) {
        const stats = await persistDocuments(db, documents);
        wroteChunks = true;
        const changes = [
          stats.urlsChanged ? `${stats.urlsChanged} com URL nova` : "",
          stats.duplicatesRemoved ? `${stats.duplicatesRemoved} duplicatas removidas` : "",
        ].filter(Boolean);
        report(`Gravado conceitual [${job.key}]: ${stats.documents} documentos, ${stats.chunks} trechos${changes.length ? `; ${changes.join(", ")}` : ""}.`);
      }

      // Central: com a listagem completa (sem --limit), remove os artigos que saíram de lá.
      if (job.key === "central" && limit === undefined && sources.length > 0) {
        const stale = await removeStaleCentralArticles(db, sources.map((s) => s.slug), removeStale);
        if (stale.skipped) report(`Remoção de artigos sumidos suspensa: ${stale.skipped}.`);
        else report(`Central: ${stale.removed} artigos que não estão mais publicados foram removidos.`);
      }
    }

    if (warnings.length > 0) {
      console.log(`\nAvisos (${warnings.length}):`);
      for (const w of warnings.slice(0, 25)) console.log(`  - ${w}`);
      if (warnings.length > 25) console.log(`  ... e mais ${warnings.length - 25}`);
    }
  }

  if (db && wroteChunks) {
    const words = await refreshLexemeStats(db);
    report(
      words === null
        ? "Estatística de palavras da busca não atualizada (aplique as migrations 0020 e 0031)."
        : `Estatística de palavras da busca atualizada: ${words} palavras.`,
    );
  }
}

main().catch((error) => {
  console.error(`\nFalha: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
