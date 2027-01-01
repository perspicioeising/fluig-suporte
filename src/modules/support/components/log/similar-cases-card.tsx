import { ExternalLink, History } from "lucide-react";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import type { SimilarCase } from "../../similar-cases-client";

const month = (d: string | null) => (d ? `${d.slice(5, 7)}/${d.slice(0, 4)}` : null);

/**
 * Casos resolvidos pelo suporte do Fluig com a MESMA mensagem de erro deste log (tickets
 * anonimizados). Não é documentação oficial: aparece marcado como orientação do time.
 */
export function SimilarCasesCard({ cases }: { cases: SimilarCase[] }) {
  if (cases.length === 0) return null;
  return (
    <CollapsiblePanel title={`Casos resolvidos parecidos (${cases.length})`} icon={History}>
      <p className="text-sm text-muted">
        Tickets já resolvidos pelo suporte com a mesma mensagem de erro deste log. (Orientação do time de suporte Fluig.) Não é
        documentação oficial: confira com os artigos dos problemas conhecidos.
      </p>
      <ul className="space-y-3">
        {cases.map((c) => (
          <li key={c.id} className="space-y-1 rounded-lg border border-border border-l-2 border-l-accent/60 p-3">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="text-sm font-medium">{c.title}</span>
              <span className="text-[11px] text-muted">
                {[c.kind === "duvida" ? "dúvida" : "erro", c.fluigVersion && `versão ${c.fluigVersion}`, month(c.solvedAt) && `resolvido em ${month(c.solvedAt)}`]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              {c.ticket &&
                (c.ticketUrl ? (
                  <a href={c.ticketUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-[11px] text-accent hover:underline" title="Abrir o ticket no Zendesk">
                    ticket {c.ticket}
                    <ExternalLink className="size-3" aria-hidden />
                  </a>
                ) : (
                  <span className="text-[11px] text-muted" title="Ticket anterior à migração do Zendesk: não abre na instância atual">
                    ticket {c.ticket}
                  </span>
                ))}
            </div>
            {c.cause && (
              <p className="text-xs">
                <span className="font-medium">Causa:</span> {c.cause}
              </p>
            )}
            {(c.resolution ?? c.answer) && (
              <p className="text-xs">
                <span className="font-medium">{c.resolution ? "O que resolveu:" : "Resposta:"}</span> {c.resolution ?? c.answer}
              </p>
            )}
            {c.signal && <p className="truncate font-mono text-[10px] text-muted" title={c.signal}>{c.signal}</p>}
          </li>
        ))}
      </ul>
    </CollapsiblePanel>
  );
}
