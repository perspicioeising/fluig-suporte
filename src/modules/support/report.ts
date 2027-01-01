/**
 * Monta o relatório técnico do atendimento em Markdown, pronto para copiar e colar.
 * Reúne o pacote de evidências (ambiente, log, configs, correlações) e, quando houver,
 * o diagnóstico da IA com as fontes citadas. Função pura.
 */

import { ADVANCED_DATASET_ARTICLE, relatesToDatasets, slowOperationMarkdown } from "./slow-ops";
import type { Source } from "@/modules/assistant/types";
import type { EvidencePackage } from "./evidence";
import { formatBytes, formatLogTime } from "./format";
import { partnerDatasetsInAnalysis, partnerLabel, partnerNote } from "./partners";

const SEVERITY_ORDER = { alta: 0, media: 1, baixa: 2 } as const;
const SEVERITY_LABEL = { alta: "Alta", media: "Média", baixa: "Baixa" } as const;
const LEVEL_NAME = { ERROR: ["erro", "erros"], WARN: ["aviso", "avisos"], FATAL: ["erro fatal", "erros fatais"] } as const;
const num = (n: number) => n.toLocaleString("pt-BR");
const ocorrencias = (n: number) => `${num(n)} ${n === 1 ? "ocorrência" : "ocorrências"}`;
/** Corta no limite sem partir palavra, com reticências. */
function clip(text: string, max: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const sp = cut.lastIndexOf(" ");
  return `${(sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,;:.]+$/, "")}…`;
}

export type ReportInput = {
  pkg: EvidencePackage;
  /** Diagnóstico da IA já gerado (Markdown), ou null se não foi executado. */
  diagnosisMarkdown: string | null;
  diagnosisSources: Source[];
  /** Data/hora da geração (parâmetro para testes determinísticos). */
  now?: Date;
};

export function buildReport({ pkg, diagnosisMarkdown, diagnosisSources, now = new Date() }: ReportInput): string {
  const L: string[] = [];
  const dateStr = now.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

  L.push("# Relatório técnico — Análise Fluig");
  L.push(`Gerado em ${dateStr} pelo Fluig Hubble.`);

  // Ambiente
  const env = pkg.logAnalysis?.summary.environment ?? [];
  if (env.length > 0) {
    L.push("\n## Ambiente");
    for (const e of env) L.push(`- **${e.label}:** ${e.value}`);
  }

  // Log
  if (pkg.logAnalysis) {
    const s = pkg.logAnalysis.summary;
    L.push("\n## Log analisado");
    L.push(`- **Arquivo:** ${pkg.logAnalysis.fileName} (${formatBytes(pkg.logAnalysis.fileSize)})`);
    L.push(`- **Eventos:** ${s.totalEvents.toLocaleString("pt-BR")} — ERROR: ${s.counts.ERROR}, WARN: ${s.counts.WARN}, FATAL: ${s.counts.FATAL}`);
    if (s.firstEpochMs !== null && s.lastEpochMs !== null) {
      L.push(`- **Período:** ${formatLogTime(s.firstEpochMs)} a ${formatLogTime(s.lastEpochMs)}`);
    }
    for (const { product, datasets } of partnerDatasetsInAnalysis(pkg.logAnalysis)) {
      L.push(`- **${partnerLabel(product)}:** ${partnerNote(product)} Neste log: ${datasets.slice(0, 8).map((d) => `\`${d}\``).join(", ")}${datasets.length > 8 ? ` e mais ${datasets.length - 8}` : ""}.`);
    }

    const av = s.availability;
    if (av.restarts.length > 0) {
      L.push("\n### Reinícios do servidor (indisponibilidade)");
      if (av.crashLoop) L.push("- **Atenção:** vários reinícios em janela curta (possível crash loop / instabilidade grave).");
      for (const r of av.restarts.slice(0, 15)) {
        const downtime = r.downtimeMs != null ? `, fora por ~${Math.round(r.downtimeMs / 1000)}s` : "";
        const cause =
          r.precededByCrashSignal === "oom"
            ? " — precedido por OutOfMemory"
            : r.precededByCrashSignal === "fatal"
              ? " — precedido por erro FATAL"
              : r.precededByShutdown
                ? " — parada registrada antes (possível manutenção)"
                : " — sem parada limpa antes (possível queda abrupta)";
        L.push(`- **${formatLogTime(r.epochMs)}** (linha ${r.line})${downtime}${cause}`);
      }
    }

    if (pkg.logAnalysis.findings.length > 0) {
      L.push("\n### Problemas conhecidos detectados");
      for (const f of pkg.logAnalysis.findings) {
        L.push(`- **[${SEVERITY_LABEL[f.issue.severity]}] ${f.issue.title}** — ${ocorrencias(f.count)}, a partir da linha ${num(f.firstLine)}`);
        L.push(`  - ${f.issue.hint}`);
        if (f.issue.reference) L.push(`  - Procedimento oficial: ${f.issue.reference}`);
      }
    }

    const groups = s.errorGroups.slice(0, 10);
    if (groups.length > 0) {
      L.push("\n### Principais erros e avisos (agrupados)");
      for (const g of groups) {
        const name = LEVEL_NAME[g.level as keyof typeof LEVEL_NAME] ?? [g.level, g.level];
        L.push(`- **${num(g.count)} ${g.count === 1 ? name[0] : name[1]}** (${g.level})${g.exception ? ` · \`${g.exception}\`` : ""}`);
        L.push(`  - ${clip(g.sample, 220)}`);
      }
    }

    if (pkg.logAnalysis.slowOperations.length > 0) {
      L.push("\n### Operações lentas (monitor JSChronos)");
      for (const op of pkg.logAnalysis.slowOperations.slice(0, 10)) {
        L.push(slowOperationMarkdown(op));
      }
      if (pkg.logAnalysis.slowOperations.some(relatesToDatasets)) {
        L.push(`- Procedimento oficial: [${ADVANCED_DATASET_ARTICLE.title}](${ADVANCED_DATASET_ARTICLE.url})`);
      }
    }
  }

  // Configurações
  for (const c of pkg.configs) {
    L.push(`\n## Configuração: ${c.fileName}`);
    if (c.parsed.jvm) {
      const j = c.parsed.jvm;
      L.push(`- **JVM:** -Xms=${j.xms ?? "?"}, -Xmx=${j.xmx ?? "?"}, Metaspace=${j.metaspace ?? "?"} (máx ${j.maxMetaspace ?? "?"})`);
    }
    const hf = c.parsed.facts;
    if (!c.parsed.jvm && hf && (hf.heapMax || hf.heapInitial)) {
      L.push(`- **JVM (host.xml):** heap ${hf.heapInitial ?? "?"}..${hf.heapMax ?? "?"}, MaxMetaspace ${hf.maxMetaspace ?? "?"}`);
    }
    for (const d of c.parsed.datasources) {
      L.push(`- **Datasource ${d.poolName}:** driver ${d.driver}, pool ${d.minPoolSize ?? "?"}..${d.maxPoolSize ?? "?"}, \`${d.connectionUrl}\``);
    }
    if (c.issues.length > 0) {
      const sorted = [...c.issues].sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
      L.push("\n### Achados da validação");
      for (const i of sorted) L.push(`- **[${SEVERITY_LABEL[i.severity]}] ${i.title}** — ${i.detail}`);
    }
  }

  // Correlações
  if (pkg.correlations.length > 0) {
    L.push("\n## Correlações log × configuração");
    for (const c of pkg.correlations) L.push(`- **${c.title}** — ${c.detail}`);
  }

  // Diagnóstico da IA
  if (diagnosisMarkdown && diagnosisMarkdown.trim()) {
    L.push("\n## Diagnóstico assistido por IA");
    L.push(diagnosisMarkdown.trim());
    const cited = diagnosisSources.filter((s) => s.cited);
    const list = cited.length > 0 ? cited : diagnosisSources;
    if (list.length > 0) {
      L.push("\n### Fontes consultadas");
      for (const s of list) L.push(`- [${s.index}] ${s.title} — ${s.url}`);
    }
    L.push("\n> Diagnóstico gerado por IA com base na documentação oficial; é apoio à investigação e pode conter erros. Confirme as causas antes de alterar o ambiente.");
  }

  L.push("\n---");
  L.push("_Credenciais e segredos foram ocultados automaticamente. Este relatório não contém o log bruto._");

  return L.join("\n");
}

/** Seção de primeiro nível (##) do relatório; a primeira (sem título) é o cabeçalho. */
export type ReportSection = { title: string; body: string };

/** Divide o Markdown do relatório nas seções ##, para a tela exibir cada uma em um bloco. Pura. */
export function splitReportSections(markdown: string): ReportSection[] {
  const out: ReportSection[] = [];
  let title = "";
  let body: string[] = [];
  const flush = () => {
    const text = body.join("\n").trim();
    if (title || text) out.push({ title, body: text });
  };
  for (const line of markdown.split("\n")) {
    const m = /^## (.+)$/.exec(line);
    if (m) {
      flush();
      title = m[1].trim();
      body = [];
    } else body.push(line);
  }
  flush();
  return out;
}

/** Cartão do relatório na tela: uma seção ## ou uma subseção ### (ex.: "Reinícios do servidor"). */
export type ReportCard = { title: string; body: string; section: string };

/**
 * Relatório organizado para leitura na tela (mesmo texto do "Copiar"): título, introdução,
 * cartões (cada ### vira o seu, com a seção ## de origem) e a nota final. Pura.
 */
export function reportCards(markdown: string): { title: string; intro: string; cards: ReportCard[]; footer: string | null } {
  const footerMatch = /\n*---\n_([^_]+)_\s*$/.exec(markdown);
  const text = footerMatch ? markdown.slice(0, footerMatch.index) : markdown;
  const sections = splitReportSections(text);
  const head = sections[0]?.title === "" ? sections.shift()! : { title: "", body: "" };
  const title = /^# (.+)$/m.exec(head.body)?.[1]?.trim() ?? "";
  const intro = head.body.replace(/^# .*\n?/m, "").trim();
  const cards: ReportCard[] = [];
  for (const s of sections) {
    const parts = s.body.split(/^### (.+)$/m);
    const lead = parts[0].trim();
    if (lead) cards.push({ title: s.title, body: lead, section: s.title });
    for (let i = 1; i < parts.length; i += 2) {
      const sub = parts[i].trim();
      const body = (parts[i + 1] ?? "").trim();
      // Subseção de um arquivo de configuração leva o nome do arquivo junto.
      const file = /^Configuração: (.+)$/.exec(s.title)?.[1];
      if (body) cards.push({ title: file ? `${sub} · ${file}` : sub, body, section: s.title });
    }
  }
  return { title, intro, cards, footer: footerMatch?.[1] ?? null };
}
