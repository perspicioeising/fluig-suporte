"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { History, LoaderCircle, Search, Send, X } from "lucide-react";
import { cn } from "@/lib/utils";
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
  counts = {},
}: {
  search: CatalogSearch;
  groups: string[];
  topicsAvailable: boolean;
  /** Entradas por tipo ("" = todas), para o número das abas. */
  counts?: Record<string, number>;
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

  const select = (on: boolean) =>
    cn("h-9 max-w-52 cursor-pointer truncate rounded-lg bg-surface-2 px-2.5 text-sm text-foreground outline-none ring-1 transition focus:ring-accent disabled:cursor-default disabled:opacity-50", on ? "ring-accent/50" : "ring-transparent");
  const kinds: { id: string; label: string }[] = [{ id: "", label: "Todas" }, ...ENTRY_KINDS.map((k) => ({ id: k as string, label: KIND_LABELS[k] }))];

  // Mesmo padrão das Avaliações e da tela Pessoas: abas por tipo, busca e seletores numa linha.
  return (
    <form
      action="/catalogo"
      method="get"
      role="search"
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        navigate(values, true);
      }}
    >
      <nav className="-mx-1 flex flex-wrap gap-1 border-b border-border/60 pb-2" aria-label="Tipo de entrada">
        {kinds.map((k) => {
          const active = values.kind === k.id;
          return (
            <button
              key={k.id || "todas"}
              type="button"
              aria-pressed={active}
              // trocar o tipo invalida o grupo (os grupos dependem do tipo)
              onClick={() => navigate({ ...values, kind: k.id, group: "" }, true)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm transition-colors",
                active ? "bg-surface-2 font-medium text-foreground" : "text-muted hover:bg-surface-2/60 hover:text-foreground",
              )}
            >
              {k.label}
              {counts[k.id] !== undefined && (
                <span className={cn("rounded-full px-1.5 text-[11px] tabular-nums", active ? "bg-primary text-primary-foreground" : "bg-surface-2 text-muted")}>
                  {counts[k.id].toLocaleString("pt-BR")}
                </span>
              )}
            </button>
          );
        })}
        <input type="hidden" name="kind" value={values.kind} />
      </nav>

      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-56 flex-1">
          <span className="sr-only">Buscar no catálogo</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <input
            id="q"
            name="q"
            type="search"
            maxLength={100}
            autoComplete="off"
            value={values.q}
            onChange={(e) => navigate({ ...values, q: e.target.value }, false)}
            placeholder="Buscar por nome, caminho ou descrição"
            className="h-9 w-full rounded-lg bg-surface-2 pr-9 pl-9 text-sm ring-1 ring-transparent outline-none transition placeholder:text-muted focus:ring-accent"
          />
          {pending && (
            <LoaderCircle role="status" aria-label="Atualizando" className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted motion-reduce:animate-none" />
          )}
        </label>

        <select
          id="method"
          name="method"
          aria-label="Método HTTP"
          value={values.method}
          onChange={(e) => navigate({ ...values, method: e.target.value }, true)}
          className={select(Boolean(values.method))}
        >
          <option value="">Qualquer método</option>
          {HTTP_METHODS.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>

        {topicsAvailable && (
          <select
            id="topic"
            name="topic"
            aria-label="Assunto"
            value={values.topic}
            onChange={(e) => navigate({ ...values, topic: e.target.value }, true)}
            className={select(Boolean(values.topic))}
          >
            <option value="">Todos os assuntos</option>
            {TOPICS.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        )}

        <select
          id="group"
          name="group"
          aria-label="Grupo (API, serviço ou classe)"
          title={values.kind ? "Grupo (API, serviço ou classe)" : "Escolha um tipo para filtrar por grupo"}
          value={values.group}
          disabled={!values.kind}
          onChange={(e) => navigate({ ...values, group: e.target.value }, true)}
          className={select(Boolean(values.group))}
        >
          <option value="">{values.kind ? "Todos os grupos" : "Grupo: escolha o tipo"}</option>
          {groups.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>

        {hasFilters && (
          <button
            type="button"
            onClick={() => navigate({ q: "", kind: "", method: "", topic: "", group: "" }, true)}
            className="inline-flex h-9 items-center gap-1 rounded-lg px-2.5 text-sm text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
          >
            <X className="size-3.5" aria-hidden />
            Limpar filtros
          </button>
        )}
        {/* Caminho fora da documentação (serviço customizado, API nova): o mesmo testador, com método e caminho livres. */}
        <Link
          href="/historico"
          title="Chamadas já feitas (REST e SOAP)"
          aria-label="Histórico de chamadas"
          className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
        >
          <History className="size-4" aria-hidden />
          <span className="hidden @3xl/main:inline">Histórico</span>
        </Link>
        <Link
          href="/catalogo/chamada"
          title="Chamar um caminho REST que não está no catálogo"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-surface-2 px-3 text-sm font-medium text-foreground transition-colors hover:bg-border/70"
        >
          <Send className="size-4 text-accent" aria-hidden />
          Chamada livre
        </Link>
        <button type="submit" className="sr-only">
          Buscar
        </button>
      </div>
    </form>
  );
}
