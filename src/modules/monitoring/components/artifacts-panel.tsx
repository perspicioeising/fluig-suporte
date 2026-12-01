"use client";

import { useMemo, useState } from "react";
import { Package, Search } from "lucide-react";
import { Panel } from "@/components/ui/panel";
import { cn } from "@/lib/utils";
import type { Artifact, MonitoringSnapshot } from "../analysis";


type Group = "apps" | "core" | "system";

const GROUPS: { id: Group; label: string; hint: string }[] = [
  { id: "apps", label: "Aplicativos", hint: "Widgets, layouts e componentes publicados (pasta apps)." },
  { id: "core", label: "Core", hint: "Pacotes do núcleo e de atualização do banco." },
  { id: "system", label: "Sistema", hint: "Serviços e APIs públicas da plataforma." },
];

const MAX_ROWS = 100;

/**
 * Artefatos instalados no ambiente (nome e md5). Útil para comparar ambientes e achar
 * widgets/layouts customizados. Busca no próprio navegador sobre a lista já coletada.
 */
export function ArtifactsPanel({ artifacts }: { artifacts: MonitoringSnapshot["artifacts"] }) {
  const [group, setGroup] = useState<Group>("apps");
  const [term, setTerm] = useState("");

  const query = term.trim().toLowerCase();
  const list: Artifact[] = artifacts[group];
  const filtered = useMemo(
    () => (query ? list.filter((a) => a.name.toLowerCase().includes(query) || a.md5.toLowerCase().includes(query)) : list),
    [list, query],
  );
  const shown = filtered.slice(0, MAX_ROWS);
  const active = GROUPS.find((g) => g.id === group)!;

  return (
    <Panel title="Artefatos instalados" icon={Package}>
      <div role="tablist" aria-label="Tipo de artefato" className="flex flex-wrap gap-1 border-b border-border">
        {GROUPS.map((g) => (
          <button
            key={g.id}
            role="tab"
            aria-selected={group === g.id}
            onClick={() => setGroup(g.id)}
            className={cn(
              "inline-flex items-center gap-1.5 px-3 py-2 text-sm text-muted hover:text-foreground",
              group === g.id && "border-b-2 border-accent font-medium text-foreground",
            )}
          >
            {g.label}
            <span className="rounded-full bg-surface-2 px-1.5 text-[11px] tabular-nums">{artifacts[g.id].length}</span>
          </button>
        ))}
      </div>

      <p className="text-xs text-muted">{active.hint}</p>

      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <input
          type="search"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder="Buscar por nome ou md5…"
          aria-label="Buscar artefatos"
          className="w-full rounded-md border border-border bg-surface-2 py-2 pr-3 pl-9 text-sm placeholder:text-muted"
        />
      </div>

      {filtered.length === 0 ? (
        <p className="text-sm text-muted">{list.length === 0 ? "Nenhum artefato informado nesta categoria." : `Nenhum artefato contém “${term.trim()}”.`}</p>
      ) : (
        <>
          <ul className="divide-y divide-border">
            {shown.map((a) => (
              <li key={`${a.name}-${a.md5}`} className="flex flex-wrap items-center gap-x-4 gap-y-0.5 py-1.5">
                <span className="min-w-0 flex-1 truncate text-sm" title={a.name}>{a.name}</span>
                <span className="font-mono text-[11px] text-muted" title="md5">{a.md5}</span>
              </li>
            ))}
          </ul>
          {filtered.length > MAX_ROWS && (
            <p className="text-xs text-muted">Mostrando {MAX_ROWS} de {filtered.length}. Refine a busca para ver os demais.</p>
          )}
        </>
      )}
    </Panel>
  );
}
