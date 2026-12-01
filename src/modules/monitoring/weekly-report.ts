import { formatPct } from "./format";
import { projectDiskFull, type TrendPoint } from "./trend";

/** Lacuna entre coletas que vale citar: mais de 2 h (ambiente fora do ar, credencial errada ou cron parado). */
const GAP_MS = 2 * 3_600_000;

const when = (at: number) =>
  new Date(at).toLocaleString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const day = (at: number) => new Date(at).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });

const pct = (used: number | null, max: number | null) => (used !== null && max !== null && max > 0 ? (used / max) * 100 : null);

function peakOf(points: TrendPoint[], get: (p: TrendPoint) => number | null): { value: number; at: number } | null {
  let best: { value: number; at: number } | null = null;
  for (const p of points) {
    const v = get(p);
    if (v !== null && Number.isFinite(v) && (!best || v > best.value)) best = { value: v, at: p.at };
  }
  return best;
}

export type WeeklyFacts = {
  collections: number;
  /** Maior intervalo sem coleta, quando passa de 2 h. */
  longestGap: { from: number; to: number } | null;
  /** Reinícios da JVM percebidos pela queda do pico (o pico só zera quando a JVM sobe de novo). */
  restarts: number;
  heapPeak: { value: number; at: number } | null;
  memoryPeak: { value: number; at: number } | null;
  disk: { first: number; last: number } | null;
  diskDays: number | null;
  usersPeak: { value: number; at: number } | null;
  healthWorst: { value: number; at: number } | null;
  worstStatus: TrendPoint["status"] | null;
};

/** Destaques da semana a partir das coletas guardadas. */
export function weeklyFacts(points: TrendPoint[]): WeeklyFacts {
  let longestGap: WeeklyFacts["longestGap"] = null;
  let restarts = 0;
  for (let i = 1; i < points.length; i++) {
    const gap = points[i].at - points[i - 1].at;
    if (gap > GAP_MS && (!longestGap || gap > longestGap.to - longestGap.from)) longestGap = { from: points[i - 1].at, to: points[i].at };
    const a = points[i - 1].heapPeak;
    const b = points[i].heapPeak;
    if (a !== null && b !== null && b < a) restarts++;
  }
  // Pico do heap: o maior entre o uso visto na coleta e o pico da JVM (que cobre o intervalo entre coletas).
  const heapPeak = peakOf(points, (p) => {
    const used = pct(p.heapUsed, p.heapMax);
    const peak = pct(p.heapPeak, p.heapMax);
    return used === null ? peak : peak === null ? used : Math.max(used, peak);
  });
  const diskPoints = points.map((p) => pct(p.diskUsed, p.diskTotal)).filter((v): v is number => v !== null);
  const projection = projectDiskFull(points);
  const rank = { ok: 0, atencao: 1, critico: 2 } as const;
  const worst = points.reduce<TrendPoint["status"] | null>((w, p) => (w === null || rank[p.status] > rank[w] ? p.status : w), null);
  return {
    collections: points.length,
    longestGap,
    restarts,
    heapPeak,
    memoryPeak: peakOf(points, (p) => pct(p.memoryUsed, p.memoryTotal)),
    disk: diskPoints.length ? { first: diskPoints[0], last: diskPoints[diskPoints.length - 1] } : null,
    diskDays: projection.kind === "enche" ? projection.days : null,
    usersPeak: peakOf(points, (p) => p.users),
    healthWorst: peakOf(points, (p) => p.healthMs),
    worstStatus: worst,
  };
}

const STATUS_ICON = { ok: "🟢", atencao: "🟠", critico: "🔴" } as const;

/** Bloco de um ambiente na mensagem semanal (texto simples do Google Chat). */
export function weeklySection(envName: string, points: TrendPoint[], notifications: number): string {
  if (points.length === 0) return `*${envName}*\n⚪ Nenhuma coleta guardada na semana. Confira se o ambiente está ativo e com usuário e senha válidos.`;
  const f = weeklyFacts(points);
  const L = [`*${envName}* ${STATUS_ICON[f.worstStatus ?? "ok"]}`];
  if (f.heapPeak) L.push(`• Heap (Old Gen): pico de ${formatPct(f.heapPeak.value)} em ${when(f.heapPeak.at)}`);
  if (f.memoryPeak) L.push(`• Memória do servidor: pico de ${formatPct(f.memoryPeak.value)}`);
  if (f.disk) {
    const delta = f.disk.last - f.disk.first;
    const change = Math.abs(delta) < 0.1 ? "estável" : `${delta > 0 ? "+" : "−"}${formatPct(Math.abs(delta))} na semana`;
    L.push(`• Disco: ${formatPct(f.disk.last)} (${change})${f.diskDays !== null ? `, pode encher em ~${Math.max(1, Math.round(f.diskDays))} dias` : ""}`);
  }
  if (f.usersPeak) L.push(`• Usuários conectados: pico de ${Math.round(f.usersPeak.value).toLocaleString("pt-BR")} em ${when(f.usersPeak.at)}`);
  if (f.healthWorst) L.push(`• healthCheck: pior latência ${Math.round(f.healthWorst.value).toLocaleString("pt-BR")} ms`);
  if (f.restarts > 0) L.push(`• Reinícios do Fluig percebidos: ${f.restarts}`);
  if (f.longestGap) {
    const hours = Math.round((f.longestGap.to - f.longestGap.from) / 3_600_000);
    L.push(`• Sem coleta por ~${hours} h (${when(f.longestGap.from)} a ${when(f.longestGap.to)}): ambiente fora do ar ou sem acesso?`);
  }
  L.push(`• ${f.collections} coleta(s) · ${notifications} aviso(s) enviados`);
  return L.join("\n");
}

/** Mensagem completa: cabeçalho com o período e um bloco por ambiente. */
export function weeklyMessage(sections: string[], from: number, to: number, appUrl: string | null): string {
  const L = [`*Fluig Radar · resumo semanal (${day(from)} a ${day(to)})*`, "", sections.join("\n\n")];
  if (appUrl) L.push("", `Abrir o Monitoramento: ${appUrl}`);
  return L.join("\n");
}
