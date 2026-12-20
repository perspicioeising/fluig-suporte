"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { HISTORY_KINDS, HISTORY_PERIODS, KIND_LABELS, PERIOD_LABELS, historyQueryString, type HistoryFilter } from "../schemas";

const DEBOUNCE_MS = 250;
const EMPTY: Required<{ [K in keyof HistoryFilter]: string }> = {
  q: "",
  kind: "",
  status: "",
  period: "",
  env: "",
  mine: "",
};

const select = (on: boolean) =>
  cn("h-9 max-w-56 cursor-pointer truncate rounded-lg bg-surface-2 px-2.5 text-sm text-foreground outline-none ring-1 transition focus:ring-accent", on ? "ring-accent/50" : "ring-transparent");

/**
 * Busca e filtros do histórico, no padrão das Avaliações e da Base de conhecimento (estado na URL;
 * a busca espera 250 ms). O resultado (sucesso/erro) fica nas abas acima. Quem usa passa `key`
 * com os filtros, então o estado local recomeça quando a URL muda (sem efeito para sincronizar).
 */
export function HistoryFilters({ filter, environments }: { filter: HistoryFilter; environments: { id: string; name: string }[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [values, setValues] = useState({ ...EMPTY, ...filter });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  function navigate(next: typeof values, immediate: boolean) {
    setValues(next);
    if (timer.current) clearTimeout(timer.current);
    const go = () => {
      // Valores vazios são omitidos por historyQueryString; a página volta para 1.
      const qs = historyQueryString(next as Partial<HistoryFilter>);
      startTransition(() => router.replace(qs ? `/historico?${qs}` : "/historico", { scroll: false }));
    };
    if (immediate) go();
    else timer.current = setTimeout(go, DEBOUNCE_MS);
  }

  const update = (key: keyof typeof values, value: string) => navigate({ ...values, [key]: value }, true);
  const hasFilters = Boolean(values.q || values.kind || values.period || values.env || values.mine);

  return (
    <form
      action="/historico"
      method="get"
      role="search"
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        navigate(values, true);
      }}
    >
      <input type="hidden" name="status" value={values.status} />
      <label className="relative min-w-56 flex-1">
        <span className="sr-only">Buscar no histórico</span>
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <input
          name="q"
          type="search"
          maxLength={100}
          autoComplete="off"
          value={values.q}
          onChange={(e) => navigate({ ...values, q: e.target.value }, false)}
          placeholder="Buscar por URL, método, operação SOAP ou erro"
          className="h-9 w-full rounded-lg bg-surface-2 pr-9 pl-9 text-sm ring-1 ring-transparent outline-none transition placeholder:text-muted focus:ring-accent"
        />
        {pending && <LoaderCircle className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted motion-reduce:animate-none" aria-label="Filtrando" />}
      </label>

      <select name="kind" aria-label="Tipo" value={values.kind} onChange={(e) => update("kind", e.target.value)} className={select(Boolean(values.kind))}>
        <option value="">REST e SOAP</option>
        {HISTORY_KINDS.map((k) => (
          <option key={k} value={k}>
            Só {KIND_LABELS[k]}
          </option>
        ))}
      </select>

      <select name="period" aria-label="Período" value={values.period} onChange={(e) => update("period", e.target.value)} className={select(Boolean(values.period))}>
        <option value="">Todo o período</option>
        {HISTORY_PERIODS.map((p) => (
          <option key={p} value={p}>
            {PERIOD_LABELS[p]}
          </option>
        ))}
      </select>

      <select name="env" aria-label="Ambiente" value={values.env} onChange={(e) => update("env", e.target.value)} className={select(Boolean(values.env))}>
        <option value="">Todos os ambientes</option>
        {environments.map((e) => (
          <option key={e.id} value={e.id}>
            {e.name}
          </option>
        ))}
      </select>

      <select name="mine" aria-label="De quem" value={values.mine} onChange={(e) => update("mine", e.target.value)} className={select(Boolean(values.mine))}>
        <option value="">Todos os membros</option>
        <option value="1">Só as minhas</option>
      </select>

      {hasFilters && (
        <button
          type="button"
          onClick={() => navigate({ ...EMPTY, status: values.status }, true)}
          className="inline-flex h-9 items-center gap-1 rounded-lg px-2.5 text-sm text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
        >
          <X className="size-3.5" aria-hidden />
          Limpar filtros
        </button>
      )}
      <button type="submit" className="sr-only">
        Filtrar
      </button>
    </form>
  );
}
