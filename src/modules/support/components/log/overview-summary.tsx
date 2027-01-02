import { ArrowRight, Building2, CircleCheck, Clock, HelpCircle, OctagonAlert, Power, Search, TriangleAlert, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { groupText, isSlowMonitorLine, issueMatches, KNOWN_ISSUES, type Severity } from "../../known-issues";
import type { AnalysisResult } from "../../stream-reader";
import { formatLogTime } from "../../format";
import { partnerDatasetsInAnalysis, partnerLabel, partnerNote } from "../../partners";

type Tone = "danger" | "warning" | "muted";
const TONE = {
  danger: { icon: "text-danger", box: "border-l-danger", ring: "bg-danger/12 text-danger", tint: "from-danger/10" },
  warning: { icon: "text-warning", box: "border-l-warning", ring: "bg-warning/15 text-warning", tint: "from-warning/10" },
  muted: { icon: "text-muted", box: "border-l-border", ring: "bg-surface-2 text-muted", tint: "from-surface-2/40" },
} as const;
const SEVERITY_TONE: Record<Severity, Tone> = { alta: "danger", media: "warning", baixa: "muted" };
const SEVERITY_RANK: Record<Severity, number> = { alta: 0, media: 1, baixa: 2 };

type Item = {
  key: string;
  tone: Tone;
  icon: LucideIcon;
  title: string;
  meta: string;
  action: { label: string; run: () => void };
};

/**
 * Leitura rápida da Visão geral: a situação do log numa frase e os pontos por onde começar
 * (reinícios, problemas conhecidos mais graves, operação mais lenta, erro sem regra mais frequente),
 * cada um com atalho. Derivado só do resultado da análise.
 */
export function OverviewSummary({
  result,
  onExpand,
  onExplore,
}: {
  result: AnalysisResult;
  /** Abre os cartões da Visão geral (causas, soluções, detalhes). */
  onExpand: () => void;
  /** Abre o explorador filtrado por um termo. */
  onExplore: (term: string, mode: "erros" | "avisos") => void;
}) {
  const { summary, findings, slowOperations } = result;
  const { restarts, crashLoop } = summary.availability;
  const items: Item[] = [];

  if (restarts.length > 0) {
    const failed = restarts.filter((r) => r.startupFailureCause).length;
    const crashes = restarts.filter((r) => r.precededByCrashSignal).length;
    items.push({
      key: "restarts",
      tone: crashLoop || failed > 0 ? "danger" : "warning",
      icon: Power,
      title: crashLoop ? `Possível crash loop: ${restarts.length} reinícios em sequência` : `${restarts.length} ${restarts.length === 1 ? "reinício" : "reinícios"} do servidor`,
      meta: [
        crashes > 0 ? `${crashes} após falta de memória ou FATAL` : null,
        failed > 0 ? `${failed} com falha na subida` : null,
        `último em ${formatLogTime(restarts[restarts.length - 1].epochMs)}`,
      ]
        .filter(Boolean)
        .join(" · "),
      action: { label: "Ver disponibilidade", run: onExpand },
    });
  }

  const topFindings = [...findings].sort((a, b) => SEVERITY_RANK[a.issue.severity] - SEVERITY_RANK[b.issue.severity] || b.count - a.count).slice(0, 3);
  for (const f of topFindings) {
    items.push({
      key: `issue-${f.issue.id}`,
      tone: SEVERITY_TONE[f.issue.severity],
      icon: f.issue.severity === "alta" ? OctagonAlert : TriangleAlert,
      title: f.issue.title,
      meta: `${f.count.toLocaleString("pt-BR")}× · a partir da linha ${f.firstLine.toLocaleString("pt-BR")}`,
      action: { label: "Causa e solução", run: onExpand },
    });
  }

  const slowest = [...slowOperations].sort((a, b) => b.maxSeconds - a.maxSeconds)[0];
  if (slowest) {
    items.push({
      key: "slow",
      tone: slowest.maxSeconds >= 60 ? "warning" : "muted",
      icon: Clock,
      title: `Operação mais lenta: ${slowest.name}`,
      meta: `até ${formatSeconds(slowest.maxSeconds)} · ${slowest.count.toLocaleString("pt-BR")}× no log${slowOperations.length > 1 ? ` · ${slowOperations.length} operações lentas no total` : ""}`,
      action: { label: "Ver operações lentas", run: onExpand },
    });
  }

  const errors = summary.errorGroups.filter((g) => g.level !== "WARN" && !isSlowMonitorLine(g.category));
  const unclassified = errors.filter((g) => !KNOWN_ISSUES.some((k) => issueMatches(k, groupText(g))));
  const topUnknown = unclassified[0];
  if (topUnknown) {
    const term = topUnknown.exception ?? topUnknown.sample.slice(0, 60);
    items.push({
      key: "unknown",
      tone: "muted",
      icon: HelpCircle,
      title: `Erro sem regra mais frequente: ${topUnknown.exception ?? topUnknown.sample}`,
      meta: `${topUnknown.count.toLocaleString("pt-BR")}× · ${topUnknown.category}`,
      action: { label: "Abrir no explorador", run: () => onExplore(term, "erros") },
    });
  }

  const totalErrors = errors.reduce((a, g) => a + g.count, 0);
  const unknownErrors = unclassified.reduce((a, g) => a + g.count, 0);
  const coverage = totalErrors > 0 ? Math.round(((totalErrors - unknownErrors) / totalErrors) * 100) : null;

  const status: Tone = items.some((i) => i.tone === "danger") ? "danger" : items.some((i) => i.tone === "warning") ? "warning" : "muted";
  const headline =
    status === "danger"
      ? "Há problemas graves neste log"
      : status === "warning"
        ? "Há pontos de atenção neste log"
        : findings.length === 0 && restarts.length === 0
          ? "Nenhum problema conhecido nem reinício neste log"
          : "Só pontos informativos neste log";
  const StatusIcon = status === "muted" ? CircleCheck : status === "danger" ? OctagonAlert : TriangleAlert;
  const partners = partnerDatasetsInAnalysis(result);

  return (
    <section className={cn("rounded-xl bg-gradient-to-br to-surface to-60% p-5 shadow-[var(--elevation-panel)]", TONE[status].tint)}>
      <div className="flex flex-wrap items-start gap-3">
        <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl", status === "muted" ? "bg-success/15 text-success" : TONE[status].ring)}>
          <StatusIcon className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold">{headline}</h2>
          <p className="mt-0.5 text-xs text-muted">
            {findings.length} {findings.length === 1 ? "problema conhecido" : "problemas conhecidos"} · {restarts.length}{" "}
            {restarts.length === 1 ? "reinício" : "reinícios"} · {slowOperations.length} {slowOperations.length === 1 ? "operação lenta" : "operações lentas"}
            {coverage !== null && ` · ${coverage}% dos erros reconhecidos por alguma regra`}
          </p>
        </div>
      </div>

      {partners.map(({ product, datasets }) => (
        <div key={product.id} className="mt-3 flex items-start gap-2.5 rounded-lg bg-accent/10 px-3 py-2.5 text-xs ring-1 ring-accent/25">
          <Building2 className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
          <p className="min-w-0">
            <span className="font-semibold">{partnerLabel(product)}</span>: {partnerNote(product)} Neste log:{" "}
            {datasets.slice(0, 8).map((d, i) => (
              <span key={d}>
                {i > 0 && ", "}
                <code className="font-mono">{d}</code>
              </span>
            ))}
            {datasets.length > 8 && ` e mais ${datasets.length - 8}`}.
          </p>
        </div>
      ))}

      {items.length > 0 && (
        <>
          <p className="mt-4 mb-2 text-[11px] font-medium tracking-wide text-muted uppercase">Por onde começar</p>
          <ul className="space-y-1.5">
            {items.slice(0, 6).map((i) => {
              const Icon = i.icon;
              return (
                <li key={i.key}>
                  <button
                    type="button"
                    onClick={i.action.run}
                    className={cn("group flex w-full items-center gap-3 rounded-lg border-l-4 bg-surface px-3 py-2 text-left transition-colors hover:bg-surface-2", TONE[i.tone].box)}
                  >
                    <Icon className={cn("size-4 shrink-0", TONE[i.tone].icon)} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium" title={i.title}>{i.title}</span>
                      <span className="block truncate text-xs text-muted">{i.meta}</span>
                    </span>
                    <span className="hidden shrink-0 items-center gap-1 text-xs text-muted group-hover:text-accent @xl/main:inline-flex">
                      {i.key === "unknown" ? <Search className="size-3.5" aria-hidden /> : null}
                      {i.action.label}
                      <ArrowRight className="size-3.5" aria-hidden />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

function formatSeconds(s: number): string {
  if (s < 60) return `${Math.round(s)} s`;
  if (s < 3600) {
    const m = Math.floor(s / 60);
    const r = Math.round(s % 60);
    return r ? `${m} min ${r} s` : `${m} min`;
  }
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return m ? `${h} h ${m} min` : `${h} h`;
}
