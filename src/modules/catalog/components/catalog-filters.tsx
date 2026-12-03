"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRightLeft, FolderTree, Layers, LoaderCircle, Search, Tag, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { ghostButton, ghostField, ghostSelect } from "@/components/ui/field-styles";
import { TOPICS } from "../topics";
import { ENTRY_KINDS, HTTP_METHODS, KIND_LABELS, LAST_SEARCH_KEY, catalogHref, type CatalogSearch } from "../types";

const DEBOUNCE_MS = 250;

type Values = {
  q: string;
  kind: string;
  method: string;
  topic: string;
  group: string;
};

/** Filtros mudaram: volta para a página 1, mantendo a quantidade por página. */
const toHref = (v: Values, por: number | undefined) => catalogHref({ ...v, por });

/** Guarda a busca atual (filtros, página e quantidade) para o "voltar" do detalhe. */
function rememberSearch(href: string) {
  try {
    sessionStorage.setItem(LAST_SEARCH_KEY, href);
  } catch {
    /* sem storage: o voltar abre o catálogo sem filtros */
  }
}

/**
 * Filtros que atualizam a lista enquanto o usuário digita ou escolhe (estado na URL).
 * O <form method="get"> continua funcionando sem JavaScript.
 */
export function CatalogFilters({
  search,
  groups,
  topicsAvailable,
}: {
  search: CatalogSearch;
  groups: string[];
  topicsAvailable: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [values, setValues] = useState<Values>({
    q: search.q ?? "",
    kind: search.kind ?? "",
    method: search.method ?? "",
    topic: search.topic ?? "",
    group: search.group ?? "",
  });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  // A busca que está na tela (vinda da URL, inclusive a página) é a que o detalhe deve restaurar.
  const currentHref = catalogHref(search);
  useEffect(() => {
    rememberSearch(currentHref);
  }, [currentHref]);

  function navigate(next: Values, immediate: boolean) {
    setValues(next);
    if (timer.current) clearTimeout(timer.current);
    const go = () => startTransition(() => router.replace(toHref(next, search.por), { scroll: false }));
    if (immediate) go();
    else timer.current = setTimeout(go, DEBOUNCE_MS);
  }

  const hasFilters = Object.values(values).some((v) => v.trim());

  return (
    <form action="/catalogo" method="get" role="search" className="space-y-1" onSubmit={(e) => {
      e.preventDefault();
      navigate(values, true);
    }}>
      <div className="relative">
        <label className="sr-only" htmlFor="q">Buscar no catálogo</label>
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <input
          id="q"
          name="q"
          type="search"
          maxLength={100}
          autoComplete="off"
          value={values.q}
          onChange={(e) => navigate({ ...values, q: e.target.value }, false)}
          placeholder="Buscar por nome, caminho ou descrição"
          className="h-10 w-full rounded-xl bg-surface pr-10 pl-10 text-sm shadow-sm ring-1 ring-border/60 transition placeholder:text-muted hover:ring-border focus:ring-2 focus:ring-accent focus:outline-none"
        />
        {pending && (
          <LoaderCircle role="status" aria-label="Atualizando" className="absolute top-1/2 right-3.5 size-4 -translate-y-1/2 animate-spin text-muted motion-reduce:animate-none" />
        )}
      </div>

      <div className="-ml-1 flex flex-wrap items-center gap-0">
        <label className={ghostField} title="Tipo de entrada do catálogo">
          <Layers className="size-3.5" aria-hidden />
          <span className="sr-only">Tipo</span>
          <select
            id="kind"
            name="kind"
            value={values.kind}
            // trocar o tipo invalida o grupo (os grupos dependem do tipo)
            onChange={(e) => navigate({ ...values, kind: e.target.value, group: "" }, true)}
            className={cn(ghostSelect, values.kind && "font-medium text-accent")}
          >
            <option value="">Tipo: todos</option>
            {ENTRY_KINDS.map((kind) => (
              <option key={kind} value={kind}>Tipo: {KIND_LABELS[kind]}</option>
            ))}
          </select>
        </label>

        <label className={ghostField} title="Método HTTP">
          <ArrowRightLeft className="size-3.5" aria-hidden />
          <span className="sr-only">Método HTTP</span>
          <select
            id="method"
            name="method"
            value={values.method}
            onChange={(e) => navigate({ ...values, method: e.target.value }, true)}
            className={cn(ghostSelect, values.method && "font-medium text-accent")}
          >
            <option value="">Método: todos</option>
            {HTTP_METHODS.map((m) => (
              <option key={m} value={m}>Método: {m}</option>
            ))}
          </select>
        </label>

        {topicsAvailable && (
          <label className={ghostField} title="Assunto">
            <Tag className="size-3.5" aria-hidden />
            <span className="sr-only">Assunto</span>
            <select
              id="topic"
              name="topic"
              value={values.topic}
              onChange={(e) => navigate({ ...values, topic: e.target.value }, true)}
              className={cn(ghostSelect, values.topic && "font-medium text-accent")}
            >
              <option value="">Assunto: todos</option>
              {TOPICS.map((t) => (
                <option key={t.id} value={t.id}>Assunto: {t.label}</option>
              ))}
            </select>
          </label>
        )}

        <label
          className={cn(ghostField, !values.kind && "opacity-60")}
          title={values.kind ? "Grupo (API, serviço ou classe)" : "Escolha um tipo para filtrar por grupo"}
        >
          <FolderTree className="size-3.5" aria-hidden />
          <span className="sr-only">Grupo (API, serviço ou classe)</span>
          <select
            id="group"
            name="group"
            value={values.group}
            disabled={!values.kind}
            onChange={(e) => navigate({ ...values, group: e.target.value }, true)}
            className={cn(ghostSelect, "max-w-48 truncate", values.group && "font-medium text-accent")}
          >
            <option value="">{values.kind ? "Grupo: todos" : "Grupo: escolha o tipo"}</option>
            {groups.map((g) => (
              <option key={g} value={g}>Grupo: {g}</option>
            ))}
          </select>
        </label>

        {hasFilters && (
          <button
            type="button"
            onClick={() => navigate({ q: "", kind: "", method: "", topic: "", group: "" }, true)}
            className={cn(ghostButton, "ml-auto")}
          >
            <X className="size-3.5" aria-hidden />
            Limpar filtros
          </button>
        )}
        <button type="submit" className="sr-only">Buscar</button>
      </div>
    </form>
  );
}
