"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { Database, FileSearch, LoaderCircle, Search } from "lucide-react";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { inspectRequest, type RequestOutcome } from "../actions";
import { DatasetView } from "./dataset-view";
import { RequestView } from "./request-view";
import type { InspectorTab } from "../tabs";


const field = "rounded-lg bg-surface px-3 py-2 text-sm ring-1 ring-border transition placeholder:text-muted focus:ring-2 focus:ring-accent focus:outline-none";

function syncUrl(params: Record<string, string | undefined>) {
  const url = new URL(window.location.href);
  for (const [k, v] of Object.entries(params)) {
    if (v) url.searchParams.set(k, v);
    else url.searchParams.delete(k);
  }
  window.history.replaceState(null, "", url);
}

/**
 * Inspetor: investiga solicitações e datasets de um ambiente pelas APIs do Fluig, com a sessão do
 * portal (somente leitura). Ambiente, aba e número da solicitação ficam na URL (link compartilhável).
 */
export function Inspector({
  environments,
  initialEnvId,
  initialTab,
  initialRequest,
}: {
  environments: { id: string; name: string }[];
  initialEnvId: string;
  initialTab: InspectorTab;
  initialRequest?: string;
}) {
  const [envId, setEnvId] = useState(initialEnvId);
  const [tab, setTab] = useState<InspectorTab>(initialTab);
  const [number, setNumber] = useState(initialRequest ?? "");
  const [outcome, setOutcome] = useState<RequestOutcome | null>(null);
  const [pending, start] = useTransition();

  const inspect = useCallback(
    (n: string, env: string) => {
      if (!n.trim()) return;
      syncUrl({ n: n.trim() });
      start(async () => setOutcome(await inspectRequest(env, n.trim())));
    },
    [],
  );

  // Link compartilhado com ?n= abre a solicitação direto.
  useEffect(() => {
    if (initialRequest && initialTab === "solicitacao") inspect(initialRequest, initialEnvId);
  }, [initialRequest, initialTab, initialEnvId, inspect]);

  const tabs: TabItem<InspectorTab>[] = [
    { id: "solicitacao", label: "Solicitação", icon: FileSearch },
    { id: "dataset", label: "Dataset", icon: Database },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Tabs
          label="O que inspecionar"
          variant="segment"
          items={tabs}
          value={tab}
          onChange={(t) => {
            setTab(t);
            syncUrl({ ver: t });
          }}
        />
        <div className="ml-auto flex items-center gap-2">
          <label htmlFor="insp-env" className="text-xs font-medium text-muted">Ambiente</label>
          <select
            id="insp-env"
            value={envId}
            onChange={(e) => {
              setEnvId(e.target.value);
              setOutcome(null);
              syncUrl({ env: e.target.value });
            }}
            className={cn(field, "min-w-48")}
          >
            {environments.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
        </div>
      </div>

      {tab === "solicitacao" && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              inspect(number, envId);
            }}
            className="flex flex-wrap items-center gap-2 rounded-xl bg-surface p-4 shadow-sm"
          >
            <div className="relative min-w-56 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
              <input
                value={number}
                onChange={(e) => setNumber(e.target.value.replace(/\D/g, ""))}
                inputMode="numeric"
                placeholder="Número da solicitação (ex.: 8642)"
                aria-label="Número da solicitação"
                className={cn(field, "h-10 w-full pl-9")}
              />
            </div>
            <button type="submit" disabled={pending || !number} className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition active:scale-[0.98] hover:opacity-90 disabled:opacity-60">
              {pending && <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />}
              Inspecionar
            </button>
            <p className="w-full text-xs text-muted">
              Mostra atividade atual, tarefas, histórico, anexos e todos os campos do formulário com o nome real (inclusive pai-filho). Só leitura.
            </p>
          </form>

          {pending && !outcome && (
            <div className="space-y-3">
              <Skeleton className="h-36 rounded-xl" />
              <Skeleton className="h-64 rounded-xl" />
            </div>
          )}
          {outcome && !outcome.ok && <p role="alert" className="rounded-xl bg-danger/10 px-4 py-3 text-sm text-danger">{outcome.error}</p>}
          {outcome?.ok && (
            <div className={cn(pending && "opacity-60 transition-opacity")}>
              <RequestView
                report={outcome.report}
                partial={outcome.partial}
                durationMs={outcome.durationMs}
                onOpenRequest={(n) => {
                  setNumber(String(n));
                  inspect(String(n), envId);
                }}
              />
            </div>
          )}
        </div>
      )}

      {tab === "dataset" && <DatasetView key={envId} environmentId={envId} />}
    </div>
  );
}
