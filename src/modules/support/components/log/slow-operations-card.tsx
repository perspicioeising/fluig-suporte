import { BookOpen, Clock, Database, GitBranch, Hourglass, Workflow } from "lucide-react";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { cn } from "@/lib/utils";
import type { SlowOperation } from "../../known-issues";
import { ADVANCED_DATASET_ARTICLE, SLOW_DONE_SECONDS, SLOW_KIND_HINT, SLOW_KIND_LABEL, STUCK_SECONDS, relatesToDatasets } from "../../slow-ops";
import { SLOW_CHECKS, type IssueSolution } from "../../solutions-types";
import { SolutionLink } from "../solution-link";
import { formatLogTime } from "../../format";
import { SEVERITY_LABEL, SEVERITY_STYLE } from "./log-styles";
import { partnerDatasetsInText, partnerNote, partnerOfDataset, type PartnerProduct } from "../../partners";

/** Etiqueta do produto do parceiro (ex.: Admissão Digital), com a explicação no hover. */
function PartnerTag({ product }: { product: PartnerProduct }) {
  return (
    <span className="rounded bg-accent/15 px-1.5 py-px font-sans text-[10px] font-medium text-accent" title={partnerNote(product)}>
      {product.product} · {product.partner}
    </span>
  );
}

/** Produto do parceiro citado na operação (nome ou datasets). */
function partnerOfOperation(op: SlowOperation): PartnerProduct | null {
  return partnerDatasetsInText(op.name)[0]?.product ?? op.datasets?.map((d) => partnerOfDataset(d.name)).find(Boolean) ?? null;
}

/** 125 -> "2min 5s"; 4000 -> "1h 6min"; 171004 -> "47h 30min". */
export function formatSeconds(total: number): string {
  if (total < 60) return `${total}s`;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${m}min`;
  return s > 0 ? `${m}min ${s}s` : `${m}min`;
}

/**
 * Operações lentas do JSChronos, da mais lenta para a menos: as que terminaram ("executou por") e as
 * que ainda rodavam ("ja esta sendo executado por"), com os datasets, threads e processos envolvidos.
 */
export function SlowOperationsCard({
  operations,
  attention = [],
  solution,
}: {
  operations: SlowOperation[];
  /** Datasets e customizações que terminaram entre 5 e 30 s (não contam como lentas). */
  attention?: SlowOperation[];
  solution: IssueSolution | undefined;
}) {
  if (operations.length === 0 && attention.length === 0) return null;
  const stuck = operations.filter((o) => o.running && o.maxSeconds >= STUCK_SECONDS).length;
  return (
    <CollapsiblePanel
      title={`Operações lentas (${operations.length})`}
      icon={Clock}
      defaultOpen={stuck > 0}
      aside={
        stuck > 0 ? (
          <span className="text-xs font-medium text-danger">{stuck} thread(s) presa(s)</span>
        ) : attention.length > 0 ? (
          <span className="text-xs text-warning">{attention.length} em atenção (5 a 30 s)</span>
        ) : undefined
      }
    >
      <p className="text-xs text-muted">
        O monitor do Fluig (JSChronos) registrou operações demoradas. Conta como lenta o que &quot;executou por&quot; mais de {SLOW_DONE_SECONDS} segundos e o
        que &quot;já está sendo executado&quot; (ainda não tinha terminado quando o aviso foi gravado). Datasets e customizações entre 5 e {SLOW_DONE_SECONDS} segundos
        ficam abaixo, em atenção.
      </p>
      <ul className="space-y-2">
        {operations.slice(0, 30).map((op) => {
          const isStuck = op.running && op.maxSeconds >= STUCK_SECONDS;
          return (
            <li key={`${op.name}|${op.running ? 1 : 0}`} className={cn("rounded-lg p-3 ring-1", isStuck ? "bg-danger/5 ring-danger/30" : "bg-surface-2/50 ring-border/50")}>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className={cn("rounded border px-1.5 py-0.5 text-[11px] font-medium", SEVERITY_STYLE[op.severity])}>{SEVERITY_LABEL[op.severity]}</span>
                <span className="font-mono font-semibold tabular-nums text-danger" title={`${op.maxSeconds.toLocaleString("pt-BR")} segundos`}>
                  {formatSeconds(op.maxSeconds)}
                </span>
                {op.running && (
                  <span
                    className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium", isStuck ? "bg-danger/15 text-danger" : "bg-warning/15 text-warning")}
                    title={isStuck ? "Ainda em execução há mais de 1 hora: a thread pode estar presa e atrasar outros jobs." : "Ainda em execução quando o aviso foi gravado."}
                  >
                    <Hourglass className="size-3" aria-hidden />
                    {isStuck ? "thread presa" : "em execução"}
                  </span>
                )}
                {op.kind && <span className="rounded-md bg-surface px-1.5 py-0.5 text-[11px] text-muted ring-1 ring-border/60">{SLOW_KIND_LABEL[op.kind]}</span>}
                <span className="ml-auto shrink-0 text-xs text-muted tabular-nums">
                  {op.count}× {op.running ? "avisos" : ""}
                  {!op.running && op.totalSeconds !== undefined && op.count > 1 && <> · {formatSeconds(op.totalSeconds)} no total</>}
                </span>
              </div>
              <p className="mt-1.5 flex min-w-0 items-center gap-2 font-mono text-xs">
                <span className="truncate" title={op.name}>{op.name}</span>
                {partnerOfOperation(op) && <PartnerTag product={partnerOfOperation(op)!} />}
              </p>

              {(op.datasets?.length || op.processes?.length || op.threads?.length) ? (
                <div className="mt-2 space-y-1.5 text-xs">
                  {op.datasets && op.datasets.length > 0 && (
                    <p className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 text-muted">
                        <Database className="size-3.5" aria-hidden /> Datasets
                      </span>
                      {op.datasets.slice(0, 8).map((d) => (
                        <span key={d.name} className="rounded-full bg-surface px-2 py-0.5 font-mono ring-1 ring-border/60" title={`${d.count} ocorrência(s); maior tempo ${d.maxSeconds} s`}>
                          {d.name} <span className="text-muted">{formatSeconds(d.maxSeconds)} · {d.count}×</span>
                          {partnerOfDataset(d.name) && (
                            <>
                              {" "}
                              <PartnerTag product={partnerOfDataset(d.name)!} />
                            </>
                          )}
                        </span>
                      ))}
                    </p>
                  )}
                  {op.processes && op.processes.length > 0 && (
                    <p className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 text-muted">
                        <Workflow className="size-3.5" aria-hidden /> Processos
                      </span>
                      {op.processes.map((p) => (
                        <span key={p} className="rounded-full bg-surface px-2 py-0.5 font-mono ring-1 ring-border/60">{p}</span>
                      ))}
                    </p>
                  )}
                  {op.threads && op.threads.length > 0 && (
                    <p className="flex flex-wrap items-center gap-1.5" title="Busque pela thread no Explorador para ver o que ela fez antes e depois">
                      <span className="inline-flex items-center gap-1 text-muted">
                        <GitBranch className="size-3.5" aria-hidden /> Threads
                      </span>
                      {op.threads.slice(0, 6).map((t) => (
                        <span key={t} className="rounded-full bg-surface px-2 py-0.5 font-mono ring-1 ring-border/60">{t}</span>
                      ))}
                    </p>
                  )}
                </div>
              ) : null}

              {op.kind && <p className="mt-2 text-xs text-muted">{isStuck ? "Ainda em execução há mais de 1 hora: provável thread presa, que pode atrasar outros jobs do agendador. " : ""}{SLOW_KIND_HINT[op.kind]}</p>}
              {relatesToDatasets(op) && (
                <a
                  href={ADVANCED_DATASET_ARTICLE.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                >
                  <BookOpen className="size-3.5" aria-hidden />
                  Como avaliar lentidão em Datasets avançados
                </a>
              )}
              {op.firstEpochMs !== undefined && op.lastEpochMs !== undefined && (
                <p className="mt-1 text-[11px] text-muted">
                  {formatLogTime(op.firstEpochMs, false)} → {formatLogTime(op.lastEpochMs, false)}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      {operations.length === 0 && <p className="text-sm text-muted">Nenhuma operação acima de {SLOW_DONE_SECONDS} segundos.</p>}
      {attention.length > 0 && (
        <div className="space-y-1.5 rounded-lg border-l-4 border-l-warning bg-warning-soft/40 p-3">
          <p className="text-xs font-semibold">
            Atenção: datasets e customizações entre 5 e {SLOW_DONE_SECONDS} segundos ({attention.length})
          </p>
          <p className="text-xs text-muted">
            Não contam como lentas, mas datasets personalizados acima de 5 segundos costumam estar ligados ao uso dos datasources nativos do Fluig no
            desenvolvimento. Vale acompanhar os mais frequentes.
          </p>
          <ul className="divide-y divide-border/50">
            {attention.slice(0, 20).map((op) => (
              <li key={op.name} className="flex flex-wrap items-center gap-2 py-1.5 text-xs">
                <span className="w-14 shrink-0 font-mono font-semibold text-warning tabular-nums">{formatSeconds(op.maxSeconds)}</span>
                <span className="min-w-0 flex-1 truncate font-mono" title={op.name}>
                  {op.name}
                  {op.datasets && op.datasets.length > 0 && <span className="text-muted"> · {op.datasets.slice(0, 3).map((d) => d.name).join(", ")}</span>}
                </span>
                {partnerOfOperation(op) && <PartnerTag product={partnerOfOperation(op)!} />}
                {op.kind && <span className="rounded-md bg-surface px-1.5 py-0.5 text-[11px] text-muted ring-1 ring-border/60">{SLOW_KIND_LABEL[op.kind]}</span>}
                <span className="shrink-0 text-muted tabular-nums">{op.count}×</span>
              </li>
            ))}
          </ul>
          {attention.length > 20 && <p className="text-[11px] text-muted">E mais {attention.length - 20}.</p>}
        </div>
      )}
      <details className="text-sm">
        <summary className="cursor-pointer text-xs font-medium text-accent">Como investigar ({SLOW_CHECKS.length} passos)</summary>
        <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-xs text-muted">
          {SLOW_CHECKS.map((c, i) => (
            <li key={i}>{c}</li>
          ))}
        </ol>
      </details>
      {solution && <SolutionLink solution={solution} />}
    </CollapsiblePanel>
  );
}
