"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Lock, Plus, Search, ServerCog, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { setEnvironmentActive } from "../actions";
import { AUTH_LABELS, AUTH_TYPES, type AuthType, type EnvironmentSummary } from "../constants";
import { CreateEnvironmentForm, CredentialsForm, DeleteEnvironment, EnvironmentEditForm, PortalAccessForm } from "./environment-forms";

const hostOf = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

type StatusFilter = "todos" | "ativos" | "inativos" | "sem-credencial";
type DrawerState = { kind: "novo" } | { kind: "editar"; id: string; tab: "dados" | "credenciais" } | null;

const normalize = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const host = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};
const SHORT_AUTH: Record<AuthType, string> = { none: "Nenhuma", basic: "Basic", bearer: "Bearer", header: "Header", oauth1: "OAuth 1.0a" };

/**
 * Chave liga/desliga da situação do ambiente, direto na lista. Atualiza na hora (otimista) e volta
 * ao valor anterior se o servidor recusar. O clique não abre o painel de edição da linha.
 */
function ActiveToggle({ id, name, active, onError }: { id: string; name: string; active: boolean; onError: (m: string | null) => void }) {
  const router = useRouter();
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  const [pending, start] = useTransition();
  // A escolha vale até a lista recarregada trazer o valor novo; aí o valor do servidor volta a mandar.
  const [seen, setSeen] = useState(active);
  if (seen !== active) {
    setSeen(active);
    setOptimistic(null);
  }
  const on = optimistic ?? active;

  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={`${on ? "Desativar" : "Ativar"} o ambiente ${name}`}
      title={on ? "Ativo: clique para desativar" : "Inativo: clique para ativar"}
      disabled={pending}
      onClick={(ev) => {
        ev.stopPropagation();
        const next = !on;
        setOptimistic(next);
        onError(null);
        start(async () => {
          const res = await setEnvironmentActive(id, next);
          if (!res?.ok) {
            setOptimistic(null);
            onError(res?.message ?? "Não foi possível alterar a situação do ambiente.");
            return;
          }
          router.refresh();
        });
      }}
      className="inline-flex items-center gap-2 rounded-full py-0.5 pr-0.5 pl-2 text-xs transition-colors hover:bg-surface-2 disabled:opacity-60"
    >
      <span className={on ? "text-success" : "text-muted"}>{on ? "Ativo" : "Inativo"}</span>
      <span className={cn("relative h-5 w-9 rounded-full transition-colors", on ? "bg-success" : "bg-muted/40")} aria-hidden>
        <span className={cn("absolute top-0.5 size-4 rounded-full bg-white shadow transition-[left]", on ? "left-[1.125rem]" : "left-0.5")} />
      </span>
    </button>
  );
}

/**
 * Lista de ambientes pensada para muitos cadastros: busca por nome ou endereço, filtros por
 * autenticação e situação, tabela compacta e edição num painel lateral (sem perder a lista de vista).
 */
export function EnvironmentsManager({
  environments,
  adminWorkspaces = [],
}: {
  environments: EnvironmentSummary[];
  /** Clientes em que o usuário é owner/admin (onde pode criar ambientes). */
  adminWorkspaces?: { id: string; name: string }[];
}) {
  // Vários clientes visíveis (analista TOTVS ou usuário de mais de um cliente): mostra o cliente.
  const multiClient = new Set(environments.map((e) => e.workspace_id)).size > 1;
  const [query, setQuery] = useState("");
  const [auth, setAuth] = useState<AuthType | "todas">("todas");
  const [status, setStatus] = useState<StatusFilter>("todos");
  const [drawer, setDrawer] = useState<DrawerState>(null);
  const [toggleError, setToggleError] = useState<string | null>(null);
  // Só owner/admin do cliente ativam/desativam (analista TOTVS em leitura vê só a situação).
  const manageable = useMemo(() => new Set(adminWorkspaces.map((w) => w.id)), [adminWorkspaces]);

  const close = useCallback(() => setDrawer(null), []);

  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDrawer(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawer]);

  const filtered = useMemo(() => {
    const words = normalize(query).split(/\s+/).filter(Boolean);
    return environments.filter((e) => {
      if (auth !== "todas" && e.auth_type !== auth) return false;
      if (status === "ativos" && !e.is_active) return false;
      if (status === "inativos" && e.is_active) return false;
      if (status === "sem-credencial" && (e.has_credentials || e.auth_type === "none")) return false;
      const hay = normalize(`${e.name} ${e.base_url} ${e.workspace_name ?? ""}`);
      return words.every((w) => hay.includes(w));
    });
  }, [environments, query, auth, status]);

  const counts = useMemo(
    () => ({
      ativos: environments.filter((e) => e.is_active).length,
      inativos: environments.filter((e) => !e.is_active).length,
      semCredencial: environments.filter((e) => !e.has_credentials && e.auth_type !== "none").length,
    }),
    [environments],
  );

  const current = drawer?.kind === "editar" ? environments.find((e) => e.id === drawer.id) ?? null : null;
  const usedAuth = AUTH_TYPES.filter((t) => environments.some((e) => e.auth_type === t));

  const chip = (active: boolean) =>
    cn("rounded-full px-3 py-1 text-xs transition-colors", active ? "bg-primary text-primary-foreground" : "bg-surface-2 text-muted hover:text-foreground");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nome ou endereço…"
            aria-label="Buscar ambientes"
            className="h-10 w-full rounded-lg bg-surface pr-3 pl-9 text-sm shadow-sm placeholder:text-muted"
          />
        </div>
        <button
          type="button"
          onClick={() => setDrawer({ kind: "novo" })}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition active:scale-[0.98] hover:opacity-90"
        >
          <Plus className="size-4" aria-hidden />
          Novo ambiente
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtros">
        {([
          ["todos", `Todos ${environments.length}`],
          ["ativos", `Ativos ${counts.ativos}`],
          ["inativos", `Inativos ${counts.inativos}`],
          ["sem-credencial", `Sem credencial ${counts.semCredencial}`],
        ] as const).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={status === id} onClick={() => setStatus(id)} className={chip(status === id)}>
            {label}
          </button>
        ))}
        {usedAuth.length > 1 && (
          <>
            <span className="mx-1 h-4 w-px bg-surface-2" aria-hidden />
            <button type="button" aria-pressed={auth === "todas"} onClick={() => setAuth("todas")} className={chip(auth === "todas")}>
              Qualquer autenticação
            </button>
            {usedAuth.map((t) => (
              <button key={t} type="button" aria-pressed={auth === t} onClick={() => setAuth(t)} className={chip(auth === t)}>
                {SHORT_AUTH[t]}
              </button>
            ))}
          </>
        )}
      </div>

      {toggleError && (
        <p role="alert" className="flex items-center justify-between gap-3 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
          {toggleError}
          <button type="button" onClick={() => setToggleError(null)} aria-label="Fechar aviso" className="rounded p-0.5 hover:bg-danger/10">
            <X className="size-4" aria-hidden />
          </button>
        </p>
      )}

      {environments.length === 0 ? (
        <div className="rounded-xl bg-surface p-10 text-center shadow-sm">
          <ServerCog className="mx-auto size-8 text-muted" aria-hidden />
          <p className="mt-3 font-medium">Nenhum ambiente cadastrado</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted">
            Cadastre o primeiro ambiente Fluig para testar APIs, importar WSDLs e monitorar.
          </p>
          <button type="button" onClick={() => setDrawer({ kind: "novo" })} className="mt-4 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
            Cadastrar ambiente
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <p className="rounded-xl bg-surface p-8 text-center text-sm text-muted shadow-sm">Nenhum ambiente com esses filtros.</p>
      ) : (
        <div className="overflow-hidden rounded-xl bg-surface shadow-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="px-4 py-3 font-medium">Ambiente</th>
                <th className="hidden px-4 py-3 font-medium @3xl/main:table-cell">Autenticação</th>
                <th className="hidden px-4 py-3 font-medium @2xl/main:table-cell">Credenciais</th>
                <th className="hidden px-4 py-3 font-medium @3xl/main:table-cell">Acesso</th>
                <th className="px-4 py-3 text-right font-medium">Situação</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((e) => {
                const selected = drawer?.kind === "editar" && drawer.id === e.id;
                const missing = !e.has_credentials && e.auth_type !== "none";
                return (
                  <tr
                    key={e.id}
                    onClick={() => setDrawer({ kind: "editar", id: e.id, tab: missing ? "credenciais" : "dados" })}
                    className={cn("cursor-pointer transition-colors odd:bg-surface-2/40 hover:bg-accent/5", selected && "bg-accent/10")}
                  >
                    <td className="max-w-0 px-4 py-2.5">
                      <button type="button" className="block w-full truncate text-left font-medium" aria-label={`Abrir ${e.name}`}>
                        {e.name}
                      </button>
                      <span className="block truncate text-xs text-muted">
                        {multiClient && e.workspace_name && <span className="mr-1.5 font-medium text-foreground/80">{e.workspace_name}</span>}
                        <span className="font-mono">{host(e.base_url)}</span>
                      </span>
                    </td>
                    <td className="hidden px-4 py-2.5 text-muted @3xl/main:table-cell">{SHORT_AUTH[e.auth_type]}</td>
                    <td className="hidden px-4 py-2.5 @2xl/main:table-cell">
                      {e.auth_type === "none" ? (
                        <span className="text-muted">—</span>
                      ) : e.has_credentials ? (
                        <span className="inline-flex items-center gap-1.5 text-success"><KeyRound className="size-3.5" aria-hidden />Cadastradas</span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-warning"><KeyRound className="size-3.5" aria-hidden />Faltando</span>
                      )}
                    </td>
                    <td className="hidden px-4 py-2.5 text-muted @3xl/main:table-cell">
                      {e.allow_write_methods ? "Leitura e escrita" : (<span className="inline-flex items-center gap-1.5"><Lock className="size-3.5" aria-hidden />Somente leitura</span>)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {e.workspace_id && manageable.has(e.workspace_id) ? (
                        <ActiveToggle id={e.id} name={e.name} active={e.is_active} onError={setToggleError} />
                      ) : (
                        <span className={cn("inline-flex items-center gap-1.5 text-xs", e.is_active ? "text-success" : "text-muted")}>
                          <span className={cn("size-2 rounded-full", e.is_active ? "bg-success" : "bg-muted/50")} aria-hidden />
                          {e.is_active ? "Ativo" : "Inativo"}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {filtered.length !== environments.length && (
            <p className="px-4 py-2 text-xs text-muted">{filtered.length} de {environments.length} ambientes</p>
          )}
        </div>
      )}

      {drawer && (
        <div className="fixed inset-0 z-50">
          <div aria-hidden onClick={close} className="absolute inset-0 bg-black/30 animate-fade-in" />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={drawer.kind === "novo" ? "Novo ambiente" : `Ambiente ${current?.name ?? ""}`}
            className="absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-surface shadow-2xl animate-slide-in-right"
          >
            <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
              <div className="min-w-0">
                <h2 className="truncate text-lg font-semibold tracking-tight">{drawer.kind === "novo" ? "Novo ambiente" : current?.name}</h2>
                {current && <p className="truncate font-mono text-xs text-muted">{current.base_url}</p>}
                {current && <p className="mt-1 text-xs text-muted">{AUTH_LABELS[current.auth_type]}</p>}
              </div>
              <button type="button" onClick={close} aria-label="Fechar (Esc)" className="rounded-md p-1.5 text-muted hover:bg-surface-2 hover:text-foreground">
                <X className="size-5" aria-hidden />
              </button>
            </div>

            {drawer.kind === "editar" && current && (
              <div className="flex gap-1 px-5" role="tablist">
                {(["dados", "credenciais"] as const).map((t) => (
                  <button
                    key={t}
                    role="tab"
                    aria-selected={drawer.tab === t}
                    onClick={() => setDrawer({ ...drawer, tab: t })}
                    className={cn("rounded-lg px-3 py-1.5 text-sm transition-colors", drawer.tab === t ? "bg-surface-2 font-medium" : "text-muted hover:text-foreground")}
                  >
                    {t === "dados" ? "Dados" : "Credenciais"}
                  </button>
                ))}
              </div>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              {drawer.kind === "novo" && <CreateEnvironmentForm onDone={close} workspaces={adminWorkspaces} />}
              {drawer.kind === "editar" && current && drawer.tab === "dados" && (
                <div className="space-y-8">
                  <EnvironmentEditForm key={current.id} env={current} />
                  <DeleteEnvironment env={current} />
                </div>
              )}
              {drawer.kind === "editar" && current && drawer.tab === "credenciais" && (
                <div className="space-y-6">
                  <CredentialsForm key={current.id} env={current} />
                  <PortalAccessForm
                    key={`portal-${current.id}`}
                    env={current}
                    siblings={environments.filter(
                      (e) => e.id !== current.id && e.auth_type === "basic" && e.has_credentials && hostOf(e.base_url) === hostOf(current.base_url),
                    )}
                  />
                </div>
              )}
              {drawer.kind === "editar" && !current && <p className="text-sm text-muted">Este ambiente não existe mais.</p>}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
