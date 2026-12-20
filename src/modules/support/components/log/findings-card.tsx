import { BookOpen, ExternalLink, Info } from "lucide-react";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { cn } from "@/lib/utils";
import type { IssueFinding } from "../../known-issues";
import type { LogLevel } from "../../log-parser";
import type { DocumentedMessage } from "../../documented-messages";
import { officialSolution, type IssueSolution } from "../../solutions-types";
import { formatLogTime } from "../../format";
import { SolutionLink } from "../solution-link";
import { LEVEL_STYLE, SEVERITY_LABEL, SEVERITY_STYLE } from "./log-styles";

const BORDER = { alta: "border-l-danger", media: "border-l-warning", baixa: "border-l-border" } as const;
const MAX_DOCUMENTED = 15;

/** Contagem por gravidade (e das mensagens documentadas), visível com o cartão fechado. */
function SeverityChips({ findings, documented }: { findings: IssueFinding[]; documented: number }) {
  return (
    <span className="hidden items-center gap-1 @xl/main:flex">
      {(["alta", "media", "baixa"] as const).map((s) => {
        const n = findings.filter((f) => f.issue.severity === s).length;
        return n > 0 ? (
          <span key={s} className={cn("rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums", SEVERITY_STYLE[s])}>
            {n} {SEVERITY_LABEL[s].toLowerCase()}
          </span>
        ) : null;
      })}
      {documented > 0 && (
        <span className="rounded-full border border-accent/30 bg-accent/8 px-2 py-0.5 text-[11px] font-medium text-accent tabular-nums">
          {documented} documentado{documented > 1 ? "s" : ""}
        </span>
      )}
    </span>
  );
}

/**
 * Problemas conhecidos do log numa lista só: as regras do catálogo (causa, gravidade, passos e
 * solução oficial) e, em seguida, as mensagens que aparecem iguais em artigos oficiais e que
 * nenhuma regra cobre (com o artigo como referência).
 */
export function FindingsCard({
  findings,
  solutions,
  documented = [],
  onOpen,
}: {
  findings: IssueFinding[];
  solutions: Map<string, IssueSolution>;
  documented?: DocumentedMessage[];
  /** Abre a mensagem no Explorador. */
  onOpen?: (term: string, level: LogLevel) => void;
}) {
  const total = findings.length + documented.length;
  return (
    <CollapsiblePanel title={`Problemas conhecidos (${total})`} icon={Info} aside={<SeverityChips findings={findings} documented={documented.length} />}>
      {total === 0 ? (
        <p className="text-sm text-muted">
          Nenhum padrão de problema conhecido foi encontrado. Isso não garante ausência de problemas; veja os grupos de erro abaixo.
        </p>
      ) : (
        <ul className="space-y-2">
          {findings.map((f) => {
            // Procedimento oficial da regra tem prioridade sobre o artigo achado pela busca na base.
            const solution = officialSolution(f.issue) ?? solutions.get(f.issue.id);
            return (
              <li key={f.issue.id} className={cn("rounded-lg border-l-4 bg-surface-2 p-3", BORDER[f.issue.severity])}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={cn("rounded border px-1.5 py-0.5 text-[11px] font-medium", SEVERITY_STYLE[f.issue.severity])}>
                    {SEVERITY_LABEL[f.issue.severity]}
                  </span>
                  <span className="text-sm font-medium">{f.issue.title}</span>
                  <span className="text-xs text-muted">
                    {f.count}× · a partir da linha {f.firstLine} · {formatLogTime(f.firstEpochMs)}
                  </span>
                </div>
                <p className="mt-1.5 text-sm text-muted">{f.issue.hint}</p>
                <p className="mt-1 font-mono text-xs break-all text-muted/80">{f.sample}</p>
                {f.issue.checks && f.issue.checks.length > 0 && (
                  <details className="mt-2 text-sm">
                    <summary className="cursor-pointer text-xs font-medium text-accent">Como investigar ({f.issue.checks.length} passos)</summary>
                    <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-xs text-muted">
                      {f.issue.checks.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ol>
                  </details>
                )}
                {solution && <SolutionLink solution={solution} issueTitle={f.issue.title} />}
              </li>
            );
          })}

          {documented.slice(0, MAX_DOCUMENTED).map((d) => (
            <li key={d.key} className="rounded-lg border-l-4 border-l-accent/50 bg-surface-2 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded border border-accent/30 bg-accent/8 px-1.5 py-0.5 text-[11px] font-medium text-accent">
                  <BookOpen className="size-3" aria-hidden />
                  Documentado
                </span>
                <span className="text-sm font-medium">{d.docs[0]?.title ?? "Mensagem citada em artigo oficial"}</span>
                <span className="text-xs text-muted">
                  <span className={cn("font-mono font-semibold", LEVEL_STYLE[d.level])}>{d.level}</span> · {d.count.toLocaleString("pt-BR")}× · a partir da linha{" "}
                  {d.firstLine} · {formatLogTime(d.firstEpochMs)}
                </span>
              </div>
              <p className="mt-1.5 text-sm text-muted">
                A mesma mensagem é citada {d.docs.length > 1 ? "nestes artigos oficiais" : "neste artigo oficial"}: confira lá a explicação e o procedimento.
              </p>
              {d.term && onOpen ? (
                <button
                  type="button"
                  onClick={() => onOpen(d.term!, d.level)}
                  className="mt-1 block w-full text-left font-mono text-xs break-all text-muted/80 hover:underline"
                  title="Ver no Explorador"
                >
                  {d.sample}
                </button>
              ) : (
                <p className="mt-1 font-mono text-xs break-all text-muted/80">{d.sample}</p>
              )}
              <ul className="mt-2 space-y-0.5">
                {d.docs.map((doc) => (
                  <li key={doc.url}>
                    <a href={doc.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
                      {doc.title}
                      <ExternalLink className="size-3 shrink-0" aria-hidden />
                    </a>
                  </li>
                ))}
              </ul>
              <p className="mt-1 font-mono text-[11px] break-all text-muted">Citado no artigo: {d.cited}</p>
            </li>
          ))}
          {documented.length > MAX_DOCUMENTED && (
            <li className="text-xs text-muted">E mais {documented.length - MAX_DOCUMENTED} mensagens documentadas (veja no Explorador).</li>
          )}
        </ul>
      )}
    </CollapsiblePanel>
  );
}
