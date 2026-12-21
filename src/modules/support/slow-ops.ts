import { partnerOfDataset } from "./partners";
/**
 * Regras das operações lentas registradas pelo JSChronos (monitor do Fluig). Código puro, testado.
 *
 * Formatos vistos no server.log:
 *   <op> executou por N segundos                                  (terminou)
 *   <op> ja esta sendo executado por N segundos params: [..., Thread = X, datasetId = Y]   (ainda rodando)
 *   params: [..., Thread = X, datasetId = Y]                      (linha seguinte, mesma thread)
 *   Fim da sincronização do Dataset : dsX                         (após datasetSync, mesma thread)
 */

export type SlowKind = "sincronizacao" | "processo" | "dataset" | "consulta" | "customizacao" | "outro";

export const SLOW_KIND_LABEL: Record<SlowKind, string> = {
  sincronizacao: "Sincronização de dataset",
  processo: "Tarefa de processo (workflow)",
  dataset: "Dataset personalizado",
  consulta: "Consulta de dataset",
  customizacao: "Evento de customização",
  outro: "Outra operação",
};

/**
 * O que cada tipo costuma indicar (orientação do time de suporte Fluig). Hipóteses para investigar,
 * não conclusões: a causa real se confirma no log da mesma thread e no código da customização.
 */
export const SLOW_KIND_HINT: Record<SlowKind, string> = {
  sincronizacao: "A sincronização do dataset está levando mais tempo que o tolerável para terminar. Veja quais datasets demoram e com que frequência sincronizam.",
  processo: "servicetask e createDataset dentro de processos geralmente têm relação com datasets de workflow; o processo aparece nos parâmetros (Process id).",
  dataset: "Datasets personalizados acima de 5 segundos costumam estar ligados ao uso dos datasources nativos do Fluig no desenvolvimento.",
  consulta: "Consulta a dataset demorada. Siga a mesma thread no log para ver o que ela chamou em seguida (outro dataset, webservice externo, banco).",
  customizacao: "Evento de customização (formulário ou processo) demorado. Revise o código do evento e o que ele consulta.",
  outro: "Operação demorada registrada pelo monitor do Fluig.",
};

/** Procedimento oficial para lentidão de datasets (indicado quando a operação envolve dataset). */
export const ADVANCED_DATASET_ARTICLE = {
  title: "Fluig - Plataforma - DES - Como avaliar lentidão em Datasets avançados",
  url: "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56892788208531-Fluig-Plataforma-DES-Como-avaliar-lentid%C3%A3o-em-Datasets-avan%C3%A7ados",
};

/** A operação lenta envolve dataset (tipo de dataset/sincronização/consulta ou datasets nos parâmetros). */
export function relatesToDatasets(op: { kind?: SlowKind; datasets?: unknown[]; name: string }): boolean {
  return (
    op.kind === "dataset" || op.kind === "consulta" || op.kind === "sincronizacao" || (op.datasets?.length ?? 0) > 0 || /dataset/i.test(op.name)
  );
}

export function slowKind(name: string): SlowKind {
  if (/datasetSync/i.test(name)) return "sincronizacao";
  if (/invokeFunction\.servicetask/i.test(name)) return "processo";
  if (/invokeFunction\.createDataset/i.test(name)) return "dataset";
  if (/DatasetFactory\.getDataset/i.test(name)) return "consulta";
  if (/invokeFunction\./i.test(name)) return "customizacao";
  return "outro";
}

/**
 * Piso para registrar uma operação que terminou ("executou por"): código customizado e datasets a
 * partir de 5 s (orientação do suporte), o resto a partir de 30 s. Só passa de 30 s conta como lenta;
 * entre 5 e 30 s fica como "atenção" (SLOW_DONE_SECONDS).
 */
export function slowThreshold(kind: SlowKind): number {
  return kind === "outro" ? 30 : 5;
}

/** "executou por" acima disto é operação lenta; abaixo (a partir do piso do tipo) é só atenção. */
export const SLOW_DONE_SECONDS = 30;

/** Lenta de fato: ainda em execução ("já está sendo executado") ou terminou acima de 30 s. */
export function isSlowOperation(op: { running?: boolean; maxSeconds: number }): boolean {
  return Boolean(op.running) || op.maxSeconds > SLOW_DONE_SECONDS;
}

/** Em execução há mais que isto: thread provavelmente presa (pode atrasar outros jobs). */
export const STUCK_SECONDS = 3600;

const UNIT = "(milissegundos?|ms|segundos?|minutos?|horas?)";
const DONE_RE = new RegExp(`(\\S+)\\s+executou por\\s+(\\d+(?:[.,]\\d+)?)\\s*${UNIT}`, "i");
const RUNNING_RE = new RegExp(`(\\S+)\\s+j[aá] est[aá] sendo executad[oa] por\\s+(\\d+(?:[.,]\\d+)?)\\s*${UNIT}`, "i");
const THREAD_RE = /Thread\s*=\s*([^,\]]+?)\s*(?:,|\])/;
const DATASET_RE = /datasetId\s*=\s*([\w.$-]+)/;
const PROCESS_RE = /Process id\s*=\s*([\w.$-]+)/;
const SYNC_END_RE = /Fim da sincroniza[çc][ãa]o do Dataset\s*:\s*([\w.$-]+)/i;

/** Filtro barato antes das expressões (a maioria das linhas não tem nada disso). */
const HINT_RE = /executou\s+por|sendo\s+executad/i;
export function mayBeSlow(message: string): boolean {
  return HINT_RE.test(message);
}

function toSeconds(value: number, unit: string): number {
  const u = unit.toLowerCase();
  if (u === "ms" || u.startsWith("milissegundo")) return value / 1000;
  if (u.startsWith("minuto")) return value * 60;
  if (u.startsWith("hora")) return value * 3600;
  return value;
}

export type SlowHit = { name: string; seconds: number; running: boolean; dataset: string | null; thread: string | null; process: string | null };

/** Lê uma linha do JSChronos (terminou ou ainda rodando). Null se não for uma. */
export function parseSlow(message: string): SlowHit | null {
  if (!mayBeSlow(message)) return null;
  const running = RUNNING_RE.exec(message);
  const m = running ?? DONE_RE.exec(message);
  if (!m) return null;
  const seconds = toSeconds(Number(m[2].replace(",", ".")), m[3]);
  if (!Number.isFinite(seconds)) return null;
  return {
    name: m[1],
    seconds,
    running: !!running,
    dataset: DATASET_RE.exec(message)?.[1] ?? null,
    thread: THREAD_RE.exec(message)?.[1]?.trim() ?? null,
    process: PROCESS_RE.exec(message)?.[1] ?? null,
  };
}

/** Linha "params: [...]" logo após um "executou por" (mesma thread): o dataset e o processo envolvidos. */
export function parseParams(message: string): { dataset: string | null; process: string | null } | null {
  if (!/^\s*params:/i.test(message)) return null;
  return { dataset: DATASET_RE.exec(message)?.[1] ?? null, process: PROCESS_RE.exec(message)?.[1] ?? null };
}

/** "Fim da sincronização do Dataset : dsX" (logo após o datasetSync, na mesma thread). */
export function parseSyncEnd(message: string): string | null {
  return message.includes("sincroniza") ? (SYNC_END_RE.exec(message)?.[1] ?? null) : null;
}

type SlowSummary = {
  name: string;
  maxSeconds: number;
  count: number;
  running?: boolean;
  kind?: SlowKind;
  datasets?: { name: string; count: number; maxSeconds: number }[];
  threads?: string[];
  processes?: string[];
  totalSeconds?: number;
  firstEpochMs?: number;
  lastEpochMs?: number;
};

/** Segundos legíveis: "57 s", "5 min 13 s", "2 h 05 min". */
export function formatSeconds(total: number): string {
  const s = Math.round(total);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return s % 60 ? `${m} min ${s % 60} s` : `${m} min`;
  const h = Math.floor(m / 60);
  return `${h} h ${String(m % 60).padStart(2, "0")} min`;
}

const vezes = (n: number) => `${n.toLocaleString("pt-BR")} ${n === 1 ? "vez" : "vezes"}`;

/** "18/12 08:01" (o log não traz fuso; mesma convenção do resto da análise, em UTC). */
function shortTime(epochMs: number): string {
  const d = new Date(epochMs);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

/**
 * Operação lenta em Markdown para o relatório: o nome em destaque e, em subitens, quantas vezes
 * executou e por quanto tempo, o período, os datasets (um por linha), os processos e as threads.
 */
export function slowOperationMarkdown(op: SlowSummary): string {
  const kind = op.kind ? ` — ${SLOW_KIND_LABEL[op.kind].toLowerCase()}` : "";
  const L = [`- **${op.name}**${kind}`];
  if (op.running) {
    L.push(
      `  - **Ainda em execução** quando o log terminou: o monitor registrou ${vezes(op.count)}, a mais longa há **${formatSeconds(op.maxSeconds)}**.` +
        (op.maxSeconds >= STUCK_SECONDS ? " Provável thread presa." : ""),
    );
  } else {
    const total = op.totalSeconds && op.count > 1 ? `; somando todas, **${formatSeconds(op.totalSeconds)}**` : "";
    L.push(`  - Executou **${vezes(op.count)}**; a mais demorada levou **${formatSeconds(op.maxSeconds)}**${total}.`);
  }
  if (op.firstEpochMs && op.lastEpochMs) {
    L.push(op.lastEpochMs - op.firstEpochMs < 60_000 ? `  - Em ${shortTime(op.firstEpochMs)}.` : `  - Entre ${shortTime(op.firstEpochMs)} e ${shortTime(op.lastEpochMs)}.`);
  }
  if (op.datasets?.length) {
    L.push(op.datasets.length === 1 ? "  - Dataset envolvido:" : "  - Datasets envolvidos:");
    for (const d of op.datasets.slice(0, 5)) {
      const partner = partnerOfDataset(d.name);
      L.push(`    - \`${d.name}\`: ${vezes(d.count)}, até ${formatSeconds(d.maxSeconds)}${partner ? ` — ${partner.product} (${partner.partner})` : ""}`);
    }
    if (op.datasets.length > 5) L.push(`    - e mais ${op.datasets.length - 5}`);
  }
  if (op.processes?.length) L.push(`  - Processos: ${op.processes.slice(0, 5).map((p) => `\`${p}\``).join(", ")}`);
  if (op.threads?.length) {
    const more = op.threads.length > 5 ? ` e mais ${op.threads.length - 5}` : "";
    L.push(`  - Threads: ${op.threads.slice(0, 5).map((t) => `\`${t}\``).join(", ")}${more}`);
  }
  return L.join("\n");
}

/** Uma linha de texto da operação lenta (contexto da IA e relatório), com o que ajuda a investigar. */
export function describeSlowOperation(op: SlowSummary, markdown = false): string {
  const name = markdown ? `**${op.name}**` : op.name;
  const state = op.running ? (op.maxSeconds >= STUCK_SECONDS ? " (AINDA EM EXECUÇÃO: provável thread presa)" : " (ainda em execução)") : "";
  const parts = [`${name}${state}: até ${op.maxSeconds}s (${op.count}×)`];
  if (op.kind) parts.push(SLOW_KIND_LABEL[op.kind].toLowerCase());
  if (op.datasets?.length) parts.push(`datasets: ${op.datasets.slice(0, 5).map((d) => `${d.name} (até ${d.maxSeconds}s, ${d.count}×)`).join(", ")}`);
  if (op.processes?.length) parts.push(`processos: ${op.processes.slice(0, 5).join(", ")}`);
  if (op.threads?.length) parts.push(`threads: ${op.threads.slice(0, 5).join(", ")}`);
  return parts.join(" · ");
}
