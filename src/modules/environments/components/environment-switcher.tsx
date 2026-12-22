"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Activity, Check, ChevronsUpDown, ExternalLink, LoaderCircle, Pencil, Search, Server, Settings2, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { AUTH_LABELS } from "../constants";
import {
  filterOptions,
  matchesFilter,
  requirementFor,
  unmetReason,
  type EnvironmentOption,
  type SwitcherFilter,
} from "../selection-shared";
import { useEnvironment } from "./environment-context";

const DOT = { ok: "bg-success", atencao: "bg-warning", critico: "bg-danger" } as const;
const STATUS_LABEL = { ok: "Saudável na última coleta", atencao: "Atenção na última coleta", critico: "Crítico na última coleta" } as const;
const MAX_SHOWN = 80;
const FILTERS: { id: SwitcherFilter; label: string }[] = [
  { id: "todos", label: "Todos" },
  { id: "favoritos", label: "Favoritos" },
  { id: "alerta", label: "Com alerta" },
  { id: "clientes", label: "Clientes" },
  { id: "testes", label: "Testes TOTVS" },
];

export const OPEN_SWITCHER_EVENT = "fis:open-env-switcher";

/** Abre o seletor do cabeçalho (usado pelas telas: "Trocar ambiente"). */
export function openEnvironmentSwitcher() {
  window.dispatchEvent(new Event(OPEN_SWITCHER_EVENT));
}

function Dot({ status }: { status: EnvironmentOption["status"] }) {
  return (
    <span
      className={cn("size-2 shrink-0 rounded-full", status ? DOT[status] : "bg-border")}
      title={status ? STATUS_LABEL[status] : "Sem coleta do Monitoramento"}
      aria-hidden
    />
  );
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

/** Destaca, no texto, as palavras buscadas (sem diferenciar acento nem maiúscula). */
function Highlight({ text, words }: { text: string; words: string[] }) {
  if (words.length === 0) return <>{text}</>;
  const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const plain = norm(text);
  const marks = new Array<boolean>(text.length).fill(false);
  for (const w of words) {
    let i = plain.indexOf(w);
    while (w && i >= 0) {
      for (let k = i; k < i + w.length; k++) marks[k] = true;
      i = plain.indexOf(w, i + w.length);
    }
  }
  const parts: { t: string; on: boolean }[] = [];
  for (let i = 0; i < text.length; i++) {
    const last = parts.at(-1);
    if (last && last.on === marks[i]) last.t += text[i];
    else parts.push({ t: text[i], on: marks[i] });
  }
  return (
    <>
      {parts.map((p, i) =>
        p.on ? (
          <mark key={i} className="rounded-sm bg-accent/20 text-inherit">
            {p.t}
          </mark>
        ) : (
          <span key={i}>{p.t}</span>
        ),
      )}
    </>
  );
}

type Row = { option: EnvironmentOption; section: string; showWorkspace: boolean };

/**
 * Seletor de ambiente do cabeçalho, feito para dezenas ou centenas de cadastros. Favoritos e recentes
 * no topo e o restante agrupado por workspace; busca com destaque, filtros rápidos, avisos só quando
 * falta algo (sem credencial, sem portal) e os ambientes que não servem para a tela atual esmaecidos
 * com o motivo. Ctrl+E abre de qualquer tela. A escolha vale para todas as telas.
 */
export function EnvironmentSwitcher() {
  const ctx = useEnvironment();
  const pathname = usePathname();
  const params = useSearchParams();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<SwitcherFilter>("todos");
  const [active, setActive] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(OPEN_SWITCHER_EVENT, onOpen);
    // Ctrl/⌘+E abre (ou fecha) o seletor de qualquer tela.
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "e") {
        e.preventDefault();
        setOpen((v) => !v);
        setActive(0);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(OPEN_SWITCHER_EVENT, onOpen);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const aba = params.get("aba");
  const requirement = useMemo(() => requirementFor(pathname, aba), [pathname, aba]);
  const words = useMemo(
    () => query.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/\s+/).filter(Boolean),
    [query],
  );

  const rows: Row[] = useMemo(() => {
    if (!ctx) return [];
    const { options, favorites, recent } = ctx;
    const multi = new Set(options.map((o) => o.workspace)).size > 1;
    // Dentro de cada grupo: os que servem para a tela primeiro, depois por nome.
    const order = (a: EnvironmentOption, b: EnvironmentOption) =>
      Number(unmetReason(a, requirement) !== null) - Number(unmetReason(b, requirement) !== null) || a.name.localeCompare(b.name, "pt-BR");
    const grouped = (list: EnvironmentOption[], fallback: string): Row[] => {
      const byWs = new Map<string, EnvironmentOption[]>();
      for (const o of list) {
        const key = multi ? (o.workspace ?? "Sem workspace") : fallback;
        byWs.set(key, [...(byWs.get(key) ?? []), o]);
      }
      return [...byWs]
        .sort(([a], [b]) => a.localeCompare(b, "pt-BR"))
        .flatMap(([section, items]) => items.sort(order).map((option) => ({ option, section, showWorkspace: false })));
    };
    const filtered = filterOptions(options, query).filter((o) => matchesFilter(o, filter, favorites));
    // Com busca ou filtro: só os resultados, agrupados por workspace.
    if (query.trim() || filter !== "todos") return grouped(filtered, "Resultados").slice(0, MAX_SHOWN);
    const byId = new Map(options.map((o) => [o.id, o]));
    const out: Row[] = [];
    const used = new Set<string>();
    for (const [section, ids] of [
      ["Favoritos", favorites],
      ["Recentes", recent],
    ] as const) {
      for (const id of ids) {
        const o = byId.get(id);
        if (!o || used.has(id)) continue;
        out.push({ option: o, section, showWorkspace: multi });
        used.add(id);
      }
    }
    return [...out, ...grouped(options.filter((o) => !used.has(o.id)), "Todos")].slice(0, MAX_SHOWN);
  }, [ctx, query, filter, requirement]);

  if (!ctx) return null;
  const { current, select, pending, favorites, toggleFavorite, options } = ctx;
  const multiClient = new Set(options.map((o) => o.workspace)).size > 1;
  const totalMatches = filterOptions(options, query).filter((o) => matchesFilter(o, filter, favorites)).length;
  const hiddenCount = Math.max(0, (query.trim() || filter !== "todos" ? totalMatches : options.length) - rows.length);
  const counts = Object.fromEntries(FILTERS.map((f) => [f.id, options.filter((o) => matchesFilter(o, f.id, favorites)).length])) as Record<SwitcherFilter, number>;

  function close() {
    setOpen(false);
    setQuery("");
    setFilter("todos");
  }

  function choose(o: EnvironmentOption) {
    close();
    if (o.id !== current?.id) select(o.id);
  }

  /** A tela atual com outro ambiente (?env=), para abrir em nova aba. */
  function hrefWith(id: string) {
    const next = new URLSearchParams(params.toString());
    next.set("env", id);
    return `${pathname}?${next.toString()}`;
  }

  function onKey(e: React.KeyboardEvent) {
    let next = active;
    if (e.key === "ArrowDown") next = Math.min(rows.length - 1, active + 1);
    else if (e.key === "ArrowUp") next = Math.max(0, active - 1);
    else if (e.key === "Enter" && rows[active]) return choose(rows[active].option);
    else if (e.key === "Escape") return close();
    else return;
    e.preventDefault();
    setActive(next);
    listRef.current?.querySelectorAll("[role=option]")[next]?.scrollIntoView({ block: "nearest" });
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
        aria-keyshortcuts="Control+E"
        title={
          current
            ? `${current.name}${current.workspace ? ` · ${current.workspace}` : ""}\n${current.host} · ${AUTH_LABELS[current.authType]}${current.portal ? " + portal" : ""}\nTrocar ambiente (Ctrl+E)`
            : "Escolher ambiente (Ctrl+E)"
        }
        className={cn(
          "group inline-flex h-9 max-w-[min(26rem,55vw)] items-center gap-2 rounded-full py-1 pr-2 pl-2.5 text-sm transition hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none",
          open && "bg-surface-2",
        )}
      >
        {pending ? (
          <LoaderCircle className="size-3.5 shrink-0 animate-spin text-muted motion-reduce:animate-none" aria-hidden />
        ) : (
          <StatusHalo status={current?.status ?? null} />
        )}
        <span className="min-w-0 truncate font-medium">{current?.name ?? "Escolher ambiente"}</span>
        {current && <span className="hidden min-w-0 truncate font-mono text-[11px] text-muted 2xl:inline">{current.host}</span>}
        <ChevronsUpDown className="size-3.5 shrink-0 text-muted transition-colors group-hover:text-foreground" aria-hidden />
      </button>

      {open && (
        <div className="absolute top-11 left-0 z-50 flex w-[32rem] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-xl bg-surface shadow-xl ring-1 ring-border animate-fade-in">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted" aria-hidden />
            <input
              autoFocus
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={onKey}
              placeholder={multiClient ? "Buscar por nome, endereço ou workspace…" : "Buscar por nome ou endereço…"}
              aria-label="Buscar ambiente"
              aria-controls="env-switcher-list"
              className="h-12 w-full bg-transparent pr-3 pl-10 text-sm placeholder:text-muted focus:outline-none"
            />
          </div>
          <div role="radiogroup" aria-label="Filtrar ambientes" className="flex flex-wrap gap-1.5 border-y border-border px-3 py-2">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                role="radio"
                aria-checked={filter === f.id}
                onClick={() => {
                  setFilter(f.id);
                  setActive(0);
                }}
                disabled={f.id !== "todos" && counts[f.id] === 0}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs transition-colors disabled:opacity-40",
                  filter === f.id ? "bg-accent/15 font-medium text-accent" : "text-muted hover:bg-surface-2 hover:text-foreground",
                )}
              >
                {f.label}
                <span className="tabular-nums opacity-70">{counts[f.id]}</span>
              </button>
            ))}
          </div>
          {requirement && (
            <p className="border-b border-border bg-surface-2/50 px-4 py-1.5 text-[11px] text-muted">
              {requirement.need === "portal"
                ? `Para ${requirement.screen}, o ambiente precisa de acesso ao portal.`
                : `Para testar no Catálogo, o ambiente precisa de credenciais.`}
            </p>
          )}
          <ul id="env-switcher-list" ref={listRef} role="listbox" aria-label="Ambientes" className="max-h-[26rem] overflow-y-auto px-1.5 pb-1.5">
            {rows.length === 0 && <li className="px-3 py-8 text-center text-sm text-muted">Nenhum ambiente encontrado.</li>}
            {rows.map(({ option: o, section, showWorkspace }, i) => {
              const reason = unmetReason(o, requirement);
              const fav = favorites.includes(o.id);
              const selected = o.id === current?.id;
              return (
                <li key={`${section}-${o.id}`} className="contents">
                  {(i === 0 || rows[i - 1].section !== section) && (
                    <p className="sticky top-0 z-10 -mx-1.5 bg-surface/95 px-4 pt-3 pb-1.5 text-[11px] font-semibold tracking-wide text-foreground/70 uppercase backdrop-blur">
                      {section}
                    </p>
                  )}
                  <div
                    role="option"
                    aria-selected={selected}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => choose(o)}
                    className={cn(
                      "group relative flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-sm",
                      i === active && "bg-surface-2",
                      selected && "bg-accent/8",
                    )}
                  >
                    <Dot status={o.status} />
                    <span className={cn("min-w-0 flex-1", reason && "opacity-55")}>
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate font-medium">
                          <Highlight text={o.name} words={words} />
                        </span>
                        {!o.hasCredentials && (
                          <span className="shrink-0 rounded-full bg-warning/15 px-1.5 py-px text-[10px] font-medium text-warning">sem credencial</span>
                        )}
                        {o.hasCredentials && !o.portal && (
                          <span className="shrink-0 rounded-full bg-surface-2 px-1.5 py-px text-[10px] text-muted ring-1 ring-border" title="Sem acesso ao portal: Monitoramento, DevTools e SOAP não abrem">
                            sem portal
                          </span>
                        )}
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-muted">
                        {showWorkspace && o.workspace && (
                          <span className="mr-1.5 text-foreground/70">
                            <Highlight text={o.workspace} words={words} />
                          </span>
                        )}
                        <span className="font-mono">
                          <Highlight text={o.host} words={words} />
                        </span>
                      </span>
                      {reason && <span className="mt-0.5 block text-[11px] text-warning">{reason}</span>}
                    </span>
                    {/* Ações rápidas: aparecem ao passar o mouse ou na linha ativa do teclado. */}
                    <span className={cn("flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100", i === active && "opacity-100")}>
                      {o.portal && (
                        <Link
                          href={`/monitoramento?env=${o.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            close();
                          }}
                          title="Abrir o Monitoramento deste ambiente"
                          aria-label={`Abrir o Monitoramento de ${o.name}`}
                          className="rounded p-1.5 text-muted transition-colors hover:bg-border/60 hover:text-foreground"
                        >
                          <Activity className="size-3.5" aria-hidden />
                        </Link>
                      )}
                      <a
                        href={hrefWith(o.id)}
                        target="_blank"
                        rel="noopener"
                        onClick={(e) => e.stopPropagation()}
                        title="Abrir esta tela com este ambiente em nova aba"
                        aria-label={`Abrir ${o.name} em nova aba`}
                        className="rounded p-1.5 text-muted transition-colors hover:bg-border/60 hover:text-foreground"
                      >
                        <ExternalLink className="size-3.5" aria-hidden />
                      </a>
                      {o.canManage && (
                        <Link
                          href={`/ambientes?editar=${o.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            close();
                          }}
                          title="Editar o ambiente"
                          aria-label={`Editar ${o.name}`}
                          className="rounded p-1.5 text-muted transition-colors hover:bg-border/60 hover:text-foreground"
                        >
                          <Pencil className="size-3.5" aria-hidden />
                        </Link>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleFavorite(o.id);
                      }}
                      aria-label={fav ? `Tirar ${o.name} dos favoritos` : `Favoritar ${o.name}`}
                      aria-pressed={fav}
                      className={cn(
                        "rounded p-1.5 transition-colors hover:bg-border/60",
                        fav ? "text-warning" : "text-muted/60 opacity-0 group-hover:opacity-100 focus:opacity-100",
                        i === active && "opacity-100",
                      )}
                    >
                      <Star className={cn("size-3.5", fav && "fill-current")} aria-hidden />
                    </button>
                    {selected ? <Check className="size-4 shrink-0 text-accent" aria-label="Em uso" /> : <span className="size-4 shrink-0" />}
                  </div>
                </li>
              );
            })}
            {hiddenCount > 0 && <li className="px-3 py-2 text-center text-xs text-muted">Mais {hiddenCount} ambiente(s): refine a busca.</li>}
          </ul>
          <div className="flex items-center gap-3 border-t border-border px-4 py-2 text-[11px] text-muted">
            <span className="hidden items-center gap-1.5 sm:inline-flex">
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd> navegar
              <Kbd>Enter</Kbd> escolher
              <Kbd>Esc</Kbd> fechar
              <Kbd>Ctrl E</Kbd> abrir
            </span>
            <Link href="/ambientes" onClick={close} className="ml-auto inline-flex items-center gap-1.5 rounded px-1.5 py-1 transition-colors hover:bg-surface-2 hover:text-foreground">
              <Settings2 className="size-3.5" aria-hidden />
              Gerenciar ambientes
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded border border-border bg-surface-2 px-1 py-px font-sans text-[10px] text-foreground/80">{children}</kbd>;
}
