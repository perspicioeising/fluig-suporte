"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Check, ChevronsUpDown, LoaderCircle, Search, Server, Settings2, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { AUTH_LABELS } from "../constants";
import { filterOptions, type EnvironmentOption } from "../selection-shared";
import { useEnvironment } from "./environment-context";

const DOT = { ok: "bg-success", atencao: "bg-warning", critico: "bg-danger" } as const;
const SHORT_AUTH: Record<EnvironmentOption["authType"], string> = { none: "Sem auth", basic: "Basic", bearer: "Bearer", header: "Header", oauth1: "OAuth" };
const MAX_SHOWN = 60;

export const OPEN_SWITCHER_EVENT = "fis:open-env-switcher";

/** Abre o seletor do cabeçalho (usado pelas telas: "Trocar ambiente"). */
export function openEnvironmentSwitcher() {
  window.dispatchEvent(new Event(OPEN_SWITCHER_EVENT));
}

function Dot({ status }: { status: EnvironmentOption["status"] }) {
  return <span className={cn("size-2 shrink-0 rounded-full", status ? DOT[status] : "bg-border")} aria-hidden />;
}

/** Ponto da situação com um halo suave; no crítico, o halo pulsa (sem animação com movimento reduzido). */
function StatusHalo({ status }: { status: EnvironmentOption["status"] }) {
  const tone = status ? DOT[status] : "bg-border";
  return (
    <span className="relative grid size-3 shrink-0 place-items-center" aria-hidden>
      <span className={cn("absolute inset-0 rounded-full opacity-30", tone, status === "critico" && "animate-ping motion-reduce:animate-none")} />
      <span className={cn("relative size-2 rounded-full", tone)} />
    </span>
  );
}

type Row = { option: EnvironmentOption; section: string };

/**
 * Seletor de ambiente do cabeçalho, feito para dezenas ou centenas de cadastros: busca por nome ou
 * endereço, favoritos e recentes no topo, situação da última coleta e o que cada ambiente acessa
 * (API REST e/ou portal). A escolha vale para todas as telas.
 */
export function EnvironmentSwitcher() {
  const ctx = useEnvironment();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(OPEN_SWITCHER_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_SWITCHER_EVENT, onOpen);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const rows: Row[] = useMemo(() => {
    if (!ctx) return [];
    const { options, favorites, recent } = ctx;
    const byId = new Map(options.map((o) => [o.id, o]));
    if (query.trim()) {
      return filterOptions(options, query)
        .sort((a, b) => Number(b.active) - Number(a.active))
        .slice(0, MAX_SHOWN)
        .map((option) => ({ option, section: "Resultados" }));
    }
    const out: Row[] = [];
    const used = new Set<string>();
    for (const id of favorites) {
      const o = byId.get(id);
      if (!o) continue;
      out.push({ option: o, section: "Favoritos" });
      used.add(id);
    }
    for (const id of recent) {
      const o = byId.get(id);
      if (!o || used.has(id)) continue;
      out.push({ option: o, section: "Recentes" });
      used.add(id);
    }
    const rest = options.filter((o) => !used.has(o.id)).sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
    for (const o of rest.slice(0, MAX_SHOWN)) out.push({ option: o, section: "Todos" });
    return out;
  }, [ctx, query]);

  if (!ctx) return null;
  const { current, select, pending, favorites, toggleFavorite, options } = ctx;
  // Mais de um cliente visível (analista TOTVS ou usuário de vários clientes): mostra o cliente.
  const multiClient = new Set(options.map((o) => o.workspace)).size > 1;
  const hiddenCount = query.trim() ? Math.max(0, filterOptions(options, query).length - MAX_SHOWN) : Math.max(0, options.length - rows.length);

  function choose(o: EnvironmentOption) {
    setOpen(false);
    setQuery("");
    if (o.id !== current?.id) select(o.id);
  }

  function onKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") setActive((i) => Math.min(rows.length - 1, i + 1));
    else if (e.key === "ArrowUp") setActive((i) => Math.max(0, i - 1));
    else if (e.key === "Enter" && rows[active]) choose(rows[active].option);
    else if (e.key === "Escape") setOpen(false);
    else return;
    e.preventDefault();
    listRef.current?.querySelectorAll("[role=option]")[active]?.scrollIntoView({ block: "nearest" });
  }

  if (options.length === 0) {
    return (
      <Link href="/ambientes" className="hidden items-center gap-2 rounded-lg bg-surface px-3 py-1.5 text-sm text-muted ring-1 ring-border hover:text-foreground sm:inline-flex">
        <Server className="size-4" aria-hidden />
        Cadastrar ambiente
      </Link>
    );
  }

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          setActive(0);
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={current ? `Ambiente usado em todas as telas: ${current.host}` : "Ambiente usado em todas as telas"}
        className={cn(
          "group inline-flex h-9 max-w-[min(22rem,50vw)] items-center gap-2 rounded-full py-1 pr-2 pl-2.5 text-sm transition hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none",
          open && "bg-surface-2",
        )}
      >
        {pending ? (
          <LoaderCircle className="size-3.5 shrink-0 animate-spin text-muted motion-reduce:animate-none" aria-hidden />
        ) : (
          <StatusHalo status={current?.status ?? null} />
        )}
        <span className="min-w-0 truncate font-medium">{current?.name ?? "Escolher ambiente"}</span>
        {current && <span className="hidden truncate font-mono text-[11px] text-muted xl:inline">{current.host}</span>}
        {current?.portal && (
          <span className="hidden shrink-0 rounded-full bg-accent/12 px-1.5 py-px text-[10px] font-medium text-accent lg:inline">Portal</span>
        )}
        <ChevronsUpDown className="size-3.5 shrink-0 text-muted transition-colors group-hover:text-foreground" aria-hidden />
      </button>

      {open && (
        <div className="absolute top-11 left-0 z-50 w-[28rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl bg-surface shadow-xl ring-1 ring-border animate-fade-in">
          <div className="relative border-b border-border">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
            <input
              autoFocus
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={onKey}
              placeholder={multiClient ? `Buscar entre ${options.length} ambiente(s) por nome, endereço ou cliente…` : `Buscar entre ${options.length} ambiente(s) por nome ou endereço…`}
              aria-label="Buscar ambiente"
              aria-controls="env-switcher-list"
              className="h-11 w-full bg-transparent pr-3 pl-9 text-sm placeholder:text-muted focus:outline-none"
            />
          </div>
          <ul id="env-switcher-list" ref={listRef} role="listbox" aria-label="Ambientes" className="max-h-96 overflow-y-auto p-1.5">
            {rows.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">Nenhum ambiente encontrado.</li>}
            {rows.map(({ option: o, section }, i) => (
              <li key={`${section}-${o.id}`} className="contents">
                {(i === 0 || rows[i - 1].section !== section) && (
                  <p className="px-2.5 pt-2 pb-1 text-[11px] font-medium tracking-wide text-muted uppercase">{section}</p>
                )}
                <div
                  role="option"
                  aria-selected={o.id === current?.id}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => choose(o)}
                  className={cn(
                    "group flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm",
                    i === active && "bg-surface-2",
                    !o.active && "opacity-50",
                  )}
                >
                  <Dot status={o.status} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate font-medium">{o.name}</span>
                      {!o.active && <span className="text-[10px] text-muted">inativo</span>}
                    </span>
                    <span className="block truncate text-[11px] text-muted">
                      {multiClient && o.workspace && <span className="mr-1.5 font-medium text-foreground/80">{o.workspace}</span>}
                      <span className="font-mono">{o.host}</span>
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[10px] text-muted" title={AUTH_LABELS[o.authType]}>
                      {SHORT_AUTH[o.authType]}
                    </span>
                    {o.portal && (
                      <span className="rounded bg-accent/12 px-1.5 py-0.5 text-[10px] text-accent" title="Acesso ao portal: Monitoramento, DevTools e SOAP">
                        Portal
                      </span>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleFavorite(o.id);
                    }}
                    aria-label={favorites.includes(o.id) ? `Tirar ${o.name} dos favoritos` : `Favoritar ${o.name}`}
                    className={cn("rounded p-1 transition-colors hover:bg-border/60", favorites.includes(o.id) ? "text-warning" : "text-muted/50 opacity-0 group-hover:opacity-100 focus:opacity-100")}
                  >
                    <Star className={cn("size-3.5", favorites.includes(o.id) && "fill-current")} aria-hidden />
                  </button>
                  {o.id === current?.id ? <Check className="size-4 shrink-0 text-accent" aria-hidden /> : <span className="size-4 shrink-0" />}
                </div>
              </li>
            ))}
            {hiddenCount > 0 && <li className="px-3 py-2 text-center text-xs text-muted">Mais {hiddenCount} ambiente(s): refine a busca.</li>}
          </ul>
          <Link
            href="/ambientes"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 border-t border-border px-4 py-2.5 text-xs text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
          >
            <Settings2 className="size-3.5" aria-hidden />
            Gerenciar ambientes
          </Link>
        </div>
      )}
    </div>
  );
}
