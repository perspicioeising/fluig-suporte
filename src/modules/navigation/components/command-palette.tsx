"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { BookOpen, Bug, CornerDownLeft, Moon, PanelLeft, Search, Sun, TextSearch, type LucideIcon } from "lucide-react";
import { loadAnalysis } from "@/modules/support/persistence";
import { requestLogSearch } from "../log-search-bridge";
import { cn } from "@/lib/utils";
import { NAV_ITEMS } from "../nav-items";
import { toggleCollapsed } from "../sidebar-store";
import { toggleTheme, useTheme } from "../theme-store";

type Command = {
  id: string;
  group: "Buscar" | "Ir para" | "Ações" | "No log analisado";
  label: string;
  hint: string;
  icon: LucideIcon;
  /** Palavras extras que também encontram o comando. */
  keywords?: string;
  run: () => void;
};

const normalize = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Cada palavra digitada precisa aparecer no texto do comando; o que casa no rótulo vem primeiro. */
function score(cmd: Command, query: string): number {
  if (!query) return 1;
  const label = normalize(cmd.label);
  const rest = normalize(`${cmd.hint} ${cmd.keywords ?? ""}`);
  let total = 0;
  for (const word of normalize(query).split(/\s+/).filter(Boolean)) {
    if (label.startsWith(word)) total += 4;
    else if (label.includes(word)) total += 3;
    else if (rest.includes(word)) total += 1;
    else return 0;
  }
  return total;
}

/**
 * Paleta de comandos (Ctrl/⌘+K): navegar e executar ações só com o teclado. Também é o caminho para
 * as ferramentas que não ficam no menu (Construtor, API Tester, SOAP, Assistente, Diagnóstico).
 */
export function CommandPalette() {
  const router = useRouter();
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const returnFocus = useRef<HTMLElement | null>(null);
  // Padrões de erro do log desta aba (sessionStorage), lidos ao abrir a paleta.
  const [logGroups, setLogGroups] = useState<{ signature: string; label: string; term: string; count: number; level: string }[]>([]);

  const commands: Command[] = useMemo(() => {
    const go = (href: string) => () => router.push(href);
    const nav: Command[] = NAV_ITEMS.map((item) => ({
      id: item.href,
      group: "Ir para",
      label: item.label,
      hint: item.description,
      icon: item.icon,
      run: go(item.href),
    }));
    const searchLog = (term: string) => () => requestLogSearch(term, (href) => router.push(href));
    const fromLog: Command[] = logGroups.map((g) => ({
      id: `log:${g.signature}`,
      group: "No log analisado",
      label: g.label,
      hint: `${g.level} · ${g.count.toLocaleString("pt-BR")} ocorrência(s)`,
      icon: Bug,
      keywords: g.term,
      run: searchLog(g.term),
    }));
    const freeText: Command[] =
      logGroups.length > 0 && query.trim().length >= 2
        ? [
            {
              id: "log:free",
              group: "No log analisado",
              label: `Buscar “${query.trim()}” nos eventos do log`,
              hint: "Abre o Explorador já filtrado por este texto.",
              icon: TextSearch,
              keywords: query,
              run: searchLog(query.trim()),
            },
          ]
        : [];
    const catalogSearch: Command[] =
      query.trim().length >= 2
        ? [
            {
              id: "catalog:free",
              group: "Buscar",
              label: `Buscar “${query.trim()}” no catálogo`,
              hint: "APIs REST, SOAP e SDK da documentação oficial.",
              icon: BookOpen,
              keywords: query,
              run: go(`/catalogo?q=${encodeURIComponent(query.trim())}`),
            },
          ]
        : [];
    return [
      ...catalogSearch,
      ...freeText,
      ...nav,
      ...fromLog,
      {
        id: "tema",
        group: "Ações",
        label: theme === "dark" ? "Mudar para o tema claro" : "Mudar para o tema escuro",
        hint: "Alterna entre claro e escuro.",
        icon: theme === "dark" ? Sun : Moon,
        keywords: "tema dark light aparência",
        run: toggleTheme,
      },
      {
        id: "menu",
        group: "Ações",
        label: "Recolher ou expandir o menu lateral",
        hint: "Mesmo atalho: Ctrl+B.",
        icon: PanelLeft,
        keywords: "sidebar barra lateral",
        run: toggleCollapsed,
      },
    ];
  }, [router, theme, logGroups, query]);

  const results = useMemo(
    () =>
      commands
        .map((c) => ({ c, s: score(c, query) }))
        .filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s)
        .map((x) => x.c),
    [commands, query],
  );

  function refreshLogGroups() {
    const groups = loadAnalysis()?.logResult?.summary.errorGroups ?? [];
    setLogGroups(
      groups.slice(0, 40).map((g) => ({
        signature: g.signature,
        label: g.exception ?? g.sample.slice(0, 90),
        term: g.exception ?? g.sample.slice(0, 60),
        count: g.count,
        level: g.level,
      })),
    );
  }

  function show() {
    refreshLogGroups();
    returnFocus.current = document.activeElement as HTMLElement | null;
    setQuery("");
    setActive(0);
    setOpen(true);
  }

  function hide() {
    setOpen(false);
    returnFocus.current?.focus?.();
  }

  function execute(cmd: Command | undefined) {
    if (!cmd) return;
    setOpen(false);
    cmd.run();
  }

  // Ctrl/⌘+K abre e fecha em qualquer lugar do app.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => {
          if (!v) {
            refreshLogGroups();
            returnFocus.current = document.activeElement as HTMLElement | null;
            setQuery("");
            setActive(0);
          }
          return !v;
        });
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={show}
        aria-label="Abrir busca e comandos (Ctrl+K)"
        title="Buscar e executar comandos (Ctrl+K)"
        className="group inline-flex h-9 items-center gap-2 rounded-full bg-surface/70 px-3 text-sm whitespace-nowrap text-muted shadow-sm ring-1 ring-border/60 transition hover:bg-surface hover:text-foreground hover:ring-border focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none md:w-72"
      >
        <Search className="size-4" aria-hidden />
        <span className="hidden truncate md:inline">Buscar APIs, telas e comandos…</span>
        <kbd className="ml-auto hidden shrink-0 items-center gap-0.5 rounded-md bg-surface-2 px-1.5 py-0.5 font-sans text-[10px] font-medium whitespace-nowrap text-muted ring-1 ring-border/60 group-hover:text-foreground md:inline-flex">Ctrl<span aria-hidden>+</span>K</kbd>
      </button>

      {/* Portal: o cabeçalho tem backdrop-filter, que prenderia o "fixed" dentro dele. */}
      {open &&
        createPortal(
        <div className="fixed inset-0 z-[60] grid place-items-start justify-items-center px-4 pt-[14vh]">
          <div aria-hidden onClick={hide} className="absolute inset-0 bg-black/60 backdrop-blur-[2px] animate-fade-in" />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Paleta de comandos"
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                hide();
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((i) => Math.min(results.length - 1, i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                execute(results[active]);
              }
            }}
            className="relative w-full max-w-xl overflow-hidden rounded-xl bg-surface shadow-2xl ring-1 ring-black/5 animate-fade-in"
          >
            <div className="flex items-center gap-3 px-4">
              <Search className="size-4 shrink-0 text-muted" aria-hidden />
              <input
                autoFocus
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActive(0);
                }}
                placeholder="Buscar API, tela, erro do log ou ação…"
                aria-label="Buscar comando"
                role="combobox"
                aria-expanded="true"
                aria-controls="cmd-list"
                className="h-12 w-full bg-transparent text-sm outline-none focus-visible:outline-none placeholder:text-muted"
              />
              <kbd className="rounded bg-surface-2 px-1.5 font-mono text-[10px] text-muted">Esc</kbd>
            </div>

            <ul id="cmd-list" role="listbox" className="max-h-[50vh] overflow-y-auto p-2">
              {results.length === 0 && (
                <li className="px-3 py-8 text-center text-sm text-muted">Nenhum comando para “{query}”.</li>
              )}
              {results.map((c, i) => {
                const Icon = c.icon;
                const showGroup = i === 0 || results[i - 1].group !== c.group;
                return (
                  <li key={c.id} role="presentation">
                    {showGroup && <p className="px-3 pt-2 pb-1 text-[11px] font-medium tracking-wide text-muted uppercase">{c.group}</p>}
                    <button
                      type="button"
                      role="option"
                      aria-selected={i === active}
                      onMouseMove={() => setActive(i)}
                      onClick={() => execute(c)}
                      className={cn(
                        "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors",
                        i === active ? "bg-surface-2" : "hover:bg-surface-2/60",
                      )}
                    >
                      <span className="grid size-8 shrink-0 place-items-center rounded-md bg-surface-2 text-accent">
                        <Icon className="size-4" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{c.label}</span>
                        <span className="block truncate text-xs text-muted">{c.hint}</span>
                      </span>
                      {i === active && <CornerDownLeft className="size-3.5 shrink-0 text-muted" aria-hidden />}
                    </button>
                  </li>
                );
              })}
            </ul>

            <div className="flex items-center gap-4 bg-surface-2/50 px-4 py-2 text-[11px] text-muted">
              <span><kbd className="rounded bg-surface-2 px-1">↑</kbd> <kbd className="rounded bg-surface-2 px-1">↓</kbd> navegar</span>
              <span><kbd className="rounded bg-surface-2 px-1">Enter</kbd> abrir</span>
              <span className="ml-auto">Ferramentas avançadas também abrem por aqui</span>
            </div>
          </div>
        </div>,
          document.body,
        )}
    </>
  );
}
