import { useMemo } from "react";
import { BookOpen, ExternalLink } from "lucide-react";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { cn } from "@/lib/utils";
import type { LogLevel } from "../../log-parser";
import type { ErrorGroup } from "../../log-analysis";
import { matchGroupsToCitations, type CitationDoc, type CitedInfoGroup, type LogCitation } from "../../log-citations";
import { LEVEL_STYLE } from "./log-styles";

const MAX = 12;

type Item = {
  key: string;
  level: LogLevel;
  sample: string;
  category: string;
  count: number;
  /** Termo para abrir no Explorador (só WARN/ERROR/FATAL ficam retidos lá). */
  term: string | null;
  cited: string;
  docs: CitationDoc[];
};

function uniqueDocs(citations: LogCitation[]): CitationDoc[] {
  const out: CitationDoc[] = [];
  for (const c of citations) for (const d of c.docs) if (!out.some((o) => o.url === d.url)) out.push(d);
  return out.slice(0, 3);
}

/**
 * Mensagens do log que aparecem, iguais, em artigos oficiais (TDN e Central). Mostra o artigo para
 * o analista conferir a explicação documentada. Determinístico, sem IA; regra em log-citations.ts.
 */
export function CitedMessagesCard({
  groups,
  citedInfo,
  citations,
  onOpen,
}: {
  groups: ErrorGroup[];
  citedInfo: CitedInfoGroup[] | undefined;
  citations: LogCitation[];
  onOpen: (term: string, level: LogLevel) => void;
}) {
  const items = useMemo(() => {
    const list: Item[] = [];
    const matches = matchGroupsToCitations(groups, citations);
    for (const g of groups) {
      const hits = matches.get(g.signature);
      if (!hits) continue;
      list.push({
        key: g.signature,
        level: g.level,
        sample: g.sample,
        category: g.category,
        count: g.count,
        term: g.sample.slice(0, 60),
        cited: hits[0].text,
        docs: uniqueDocs(hits),
      });
    }
    const byNorm = new Map(citations.map((c) => [c.norm, c]));
    for (const g of citedInfo ?? []) {
      const c = byNorm.get(g.norm);
      if (!c) continue;
      list.push({ key: `info|${g.norm}`, level: "INFO", sample: g.sample, category: g.category, count: g.count, term: null, cited: c.text, docs: uniqueDocs([c]) });
    }
    return list.sort((a, b) => b.count - a.count);
  }, [groups, citedInfo, citations]);

  if (items.length === 0) return null;
  return (
    <CollapsiblePanel title={`Mensagens citadas na documentação oficial (${items.length})`} icon={BookOpen}>
      <p className="text-sm text-muted">
        Estas mensagens do log aparecem, iguais, em artigos oficiais do TDN ou da Central de Atendimento. Confira no artigo
        a explicação e o procedimento documentados.
      </p>
      <ul className="space-y-2">
        {items.slice(0, MAX).map((it) => (
          <li key={it.key} className="rounded-lg bg-surface-2 p-3">
            <div className="flex items-start gap-3">
              <span className={cn("w-12 shrink-0 font-mono text-[11px] font-semibold", LEVEL_STYLE[it.level])}>{it.level}</span>
              <span className="min-w-0 flex-1">
                {it.term ? (
                  <button
                    type="button"
                    onClick={() => onOpen(it.term!, it.level)}
                    className="block w-full truncate text-left font-mono text-xs hover:underline"
                    title="Ver no Explorador"
                  >
                    {it.sample}
                  </button>
                ) : (
                  <span className="block truncate font-mono text-xs" title={it.sample}>
                    {it.sample}
                  </span>
                )}
                <span className="block truncate font-mono text-[10px] text-muted">{it.category}</span>
              </span>
              <span className="shrink-0 text-xs font-medium tabular-nums">{it.count.toLocaleString("pt-BR")}×</span>
            </div>
            <div className="mt-2 rounded-md border border-accent/30 bg-accent/5 p-2.5">
              <p className="text-xs font-medium text-accent">
                {it.docs.length > 1 ? "Artigos oficiais que citam esta mesma mensagem" : "Artigo oficial que cita esta mesma mensagem"}
              </p>
              <ul className="mt-1 space-y-0.5">
                {it.docs.map((d) => (
                  <li key={d.url}>
                    <a href={d.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-medium hover:underline">
                      {d.title}
                      <ExternalLink className="size-3 shrink-0 text-muted" aria-hidden />
                    </a>
                  </li>
                ))}
              </ul>
              <p className="mt-1 font-mono text-[11px] break-all text-muted">Citado no artigo: {it.cited}</p>
            </div>
          </li>
        ))}
      </ul>
      {items.length > MAX && <p className="text-xs text-muted">E mais {items.length - MAX} mensagens citadas.</p>}
    </CollapsiblePanel>
  );
}
