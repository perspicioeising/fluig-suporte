"use client";
import { useState } from "react";
import { ExternalLink, History } from "lucide-react";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import type { SimilarCasesResult } from "../../similar-cases-client";

const month = (d: string | null) => (d ? `${d.slice(5, 7)}/${d.slice(0, 4)}` : null);
/** Casos visíveis antes de "Mostrar todos". */
const INITIAL = 5;

/**
 * Casos resolvidos pelo suporte do Fluig ligados a este log por uma linha de log ESPECÍFICA (a primeira
 * linha de um erro ou uma "Caused by:"), comparada com todos os padrões do arquivo. Avisos que aparecem
 * em muitos tickets sem relação não ligam casos. Não é documentação oficial: marcado como orientação do time.
 */
export function SimilarCasesCard({ result }: { result: SimilarCasesResult }) {
  const [all, setAll] = useState(false);
  const { cases, total } = result;
  if (cases.length === 0) return null;
  const shown = all ? cases : cases.slice(0, INITIAL);
  return (
    <CollapsiblePanel title={`Casos resolvidos parecidos (${total})`} icon={History}>
      <p className="text-sm text-muted">
        Tickets já resolvidos pelo suporte com uma linha de erro específica igual a deste log (a mensagem do erro ou a causa em{" "}
        <code>Caused by:</code>). Todos os padrões do arquivo foram comparados; avisos comuns a muitos tickets não contam. (Orientação do
        time de suporte Fluig.) Não é documentação oficial: confira com os artigos dos problemas conhecidos.
      </p>
      <ul className="space-y-3">
        {shown.map((c) => (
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
            {c.signal && (
              <p className="truncate text-[10px] text-muted" title={c.signal}>
                Ligado pela linha: <span className="font-mono">{c.signal}</span>
              </p>
            )}
          </li>
        ))}
      </ul>
      {cases.length > INITIAL && (
        <button type="button" onClick={() => setAll((v) => !v)} className="text-xs font-medium text-accent hover:underline">
          {all ? "Mostrar menos" : `Mostrar todos (${cases.length})`}
        </button>
      )}
      {total > cases.length && <p className="text-[11px] text-muted">Mostrando os {cases.length} mais próximos de {total}.</p>}
    </CollapsiblePanel>
  );
}
