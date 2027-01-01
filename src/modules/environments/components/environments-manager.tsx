"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  CircleCheck,
  KeyRound,
  Lock,
  PencilLine,
  Plus,
  Power,
  Search,
  Server,
  ServerCog,
  TriangleAlert,
  X,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { countLabel } from "@/lib/plural";
import { Avatar } from "@/modules/profile/components/avatar";
import { setEnvironmentActive } from "../actions";
import {
  AUTH_LABELS,
  AUTH_TYPES,
  ENVIRONMENT_KIND_LABELS,
  type EnvironmentKind,
  type AuthType,
  type EnvironmentSummary,
} from "../constants";
import {
  EMPTY_FILTERS,
  countEnvironments,
  filterEnvironments,
  groupByClient,
  missingCredentials,
  type EnvironmentFilters,
  type StatusFilter,
} from "../environments-view";
import { ExpandAllToggle } from "@/components/ui/collapsible-panel";
import { Tabs } from "@/components/ui/tabs";
import { useEnvironment } from "./environment-context";
import {
  CreateEnvironmentForm,
  CredentialsForm,
  DeleteEnvironment,
  EnvironmentEditForm,
  PortalAccessForm,
} from "./environment-forms";

const hostOf = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

type DrawerState =
  | { kind: "novo" }
  | { kind: "editar"; id: string; tab: "dados" | "credenciais" }
  | null;

const SHORT_AUTH: Record<AuthType, string> = {
  none: "Nenhuma",
  basic: "Basic",
  bearer: "Bearer",
  header: "Header",
  oauth1: "OAuth 1.0a",
};

const selectClass = (on: boolean) =>
  cn("h-9 cursor-pointer rounded-lg bg-surface-2 px-2.5 text-sm text-foreground outline-none ring-1 transition focus:ring-accent", on ? "ring-accent/50" : "ring-transparent");

/**
 * Chave liga/desliga da situação do ambiente, direto na lista. Atualiza na hora (otimista) e volta
 * ao valor anterior se o servidor recusar. O clique não abre o painel de edição da linha.
 */
function ActiveToggle({
  id,
  name,
  active,
  onError,
}: {
  id: string;
  name: string;
  active: boolean;
  onError: (m: string | null) => void;
}) {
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
      title={
        on ? "Ativo: clique para desativar" : "Inativo: clique para ativar"
      }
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
            onError(
              res?.message ??
                "Não foi possível alterar a situação do ambiente.",
            );
            return;
          }
          router.refresh();
        });
      }}
      className="inline-flex items-center gap-2 rounded-full py-0.5 pr-0.5 pl-2 text-xs transition-colors hover:bg-surface-2 disabled:opacity-60"
    >
      <span className={on ? "text-success" : "text-muted"}>
        {on ? "Ativo" : "Inativo"}
      </span>
      <span
        className={cn(
          "relative h-5 w-9 rounded-full transition-colors",
          on ? "bg-success" : "bg-muted/40",
        )}
        aria-hidden
      >
        <span
          className={cn(
            "absolute top-0.5 size-4 rounded-full bg-white shadow transition-[left]",
            on ? "left-[1.125rem]" : "left-0.5",
          )}
        />
      </span>
    </button>
  );
}

/** Resumo clicável: cada cartão é também um filtro da lista. */
function SummaryCard({
  icon: Icon,
  label,
  value,
  hint,
  tone,
  active,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  value: number;
  hint: string;
  tone: "accent" | "success" | "warning";
  active: boolean;
  onClick: () => void;
}) {
  const toneText = {
    accent: "text-accent",
    success: "text-success",
    warning: "text-warning",
  }[tone];
  const highlight = value > 0 && tone === "warning";
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "group flex flex-col gap-1 rounded-xl bg-surface p-4 text-left shadow-sm ring-1 transition hover:-translate-y-0.5 hover:shadow-md active:scale-[0.99]",
        active ? "ring-2 ring-accent" : "ring-transparent",
      )}
    >
      <span className="flex items-center gap-2 text-xs font-medium text-muted">
        <Icon
          className={cn("size-4", value === 0 ? "text-muted" : toneText)}
          aria-hidden
        />
        {label}
      </span>
      <span
        className={cn(
          "text-2xl font-semibold tabular-nums",
          highlight ? toneText : "text-foreground",
        )}
      >
        {value.toLocaleString("pt-BR")}
      </span>
      <span className="text-xs text-muted group-hover:text-foreground">
        {hint}
      </span>
    </button>
  );
}

function AuthBadge({ type }: { type: AuthType }) {
  return (
    <span className="inline-flex rounded-md bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium text-muted ring-1 ring-border/60">
      {SHORT_AUTH[type]}
    </span>
  );
}

function CredentialStatus({ env }: { env: EnvironmentSummary }) {
  if (env.auth_type === "none")
    return <span className="text-xs text-muted">Não usa</span>;
  return env.has_credentials ? (
    <span className="inline-flex items-center gap-1.5 text-xs text-success">
      <KeyRound className="size-3.5" aria-hidden />
      Cadastradas
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-warning/10 px-1.5 py-0.5 text-xs font-medium text-warning">
      <TriangleAlert className="size-3.5" aria-hidden />
      Faltando
    </span>
  );
}

function AccessStatus({ write }: { write: boolean }) {
  // Discreto na linha (costuma valer para quase todos); o total fica no resumo do topo.
  return write ? (
    <span
      title="O Fluig Hubble pode enviar POST, PUT, PATCH e DELETE a este ambiente"
      className="inline-flex items-center gap-1.5 text-xs text-foreground/80"
    >
      <PencilLine className="size-3.5 text-warning" aria-hidden />
      Leitura e escrita
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted">
      <Lock className="size-3.5" aria-hidden />
      Somente leitura
    </span>
  );
}

/**
 * Lista de ambientes pensada para muitos cadastros: resumo clicável, busca e filtros (workspace,
 * autenticação, situação), grupos por workspace e edição num painel lateral (sem perder a lista de vista).
 */
export function EnvironmentsManager({
  environments,
  adminWorkspaces = [],
  initialEditId,
}: {
  environments: EnvironmentSummary[];
  /** Abre a edição deste ambiente ao carregar (atalho "Editar" do seletor do cabeçalho). */
  initialEditId?: string;
  /** Workspaces em que o usuário é owner/admin (onde pode criar ambientes). */
  adminWorkspaces?: { id: string; name: string }[];
}) {
  const clients = useMemo(() => {
    const byId = new Map<string, string>();
    for (const e of environments)
      if (e.workspace_id)
        byId.set(e.workspace_id, e.workspace_name ?? "Sem nome");
    return [...byId]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  }, [environments]);
  // Vários clientes visíveis (analista TOTVS ou usuário de mais de um cliente): agrupa e filtra por cliente.
  const multiClient = clients.length > 1;
  const [filters, setFilters] = useState<EnvironmentFilters>(EMPTY_FILTERS);
  // Grupos por cliente começam fechados (a lista fica curta mesmo com muitos clientes). Com busca ou
  // filtro ativo, abrem sozinhos para mostrar o resultado; nesse modo, o clique fecha um grupo.
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [hiddenWhileFiltering, setHiddenWhileFiltering] = useState<Set<string>>(
    () => new Set(),
  );
  const [drawer, setDrawer] = useState<DrawerState>(() =>
    initialEditId && environments.some((e) => e.id === initialEditId)
      ? { kind: "editar", id: initialEditId, tab: "dados" }
      : null,
  );
  const [toggleError, setToggleError] = useState<string | null>(null);
  const currentId = useEnvironment()?.current?.id ?? null;
  // Só owner/admin do cliente ativam/desativam (analista TOTVS em leitura vê só a situação).
  const manageable = useMemo(
    () => new Set(adminWorkspaces.map((w) => w.id)),
    [adminWorkspaces],
  );
  const set = <K extends keyof EnvironmentFilters>(
    key: K,
    value: EnvironmentFilters[K],
  ) => setFilters((f) => ({ ...f, [key]: value }));

  const close = useCallback(() => setDrawer(null), []);

  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDrawer(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawer]);

  const filtered = useMemo(
    () => filterEnvironments(environments, filters),
    [environments, filters],
  );
  const counts = useMemo(() => countEnvironments(environments), [environments]);
  const groups = useMemo(
    () =>
      multiClient && filters.client === "todos"
        ? groupByClient(filtered, currentId)
        : [
            {
              id: "todos",
              name: "",
              items: groupByClient(filtered, currentId).flatMap((g) => g.items),
            },
          ],
    [filtered, multiClient, filters.client, currentId],
  );
  const grouped = multiClient && filters.client === "todos";
  const filtering = JSON.stringify(filters) !== JSON.stringify(EMPTY_FILTERS);

  const current =
    drawer?.kind === "editar"
      ? (environments.find((e) => e.id === drawer.id) ?? null)
      : null;
  const usedAuth = AUTH_TYPES.filter((t) =>
    environments.some((e) => e.auth_type === t),
  );
  const toggleStatus = (s: StatusFilter) =>
    set("status", filters.status === s ? "todos" : s);
  const flip = (set: Set<string>, id: string) => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  };
  const toggleGroup = (id: string) =>
    filtering
      ? setHiddenWhileFiltering((prev) => flip(prev, id))
      : setExpanded((prev) => flip(prev, id));
  const allOpen = groups.every((g) => expanded.has(g.id));

  return (
    <div className="space-y-4">
      {environments.length > 0 && (
        <div className="grid grid-cols-2 gap-3 @4xl/main:grid-cols-4">
          <SummaryCard
            icon={Server}
            label="Ambientes"
            value={counts.total}
            hint={
              multiClient
                ? `em ${countLabel(clients.length, "workspace", "workspaces")}`
                : "cadastrados"
            }
            tone="accent"
            active={filters.status === "todos"}
            onClick={() => set("status", "todos")}
          />
          <SummaryCard
            icon={Power}
            label="Ativos"
            value={counts.ativos}
            hint={
              counts.inativos
                ? `${counts.inativos} inativo${counts.inativos === 1 ? "" : "s"}`
                : "todos ativos"
            }
            tone="success"
            active={filters.status === "ativos"}
            onClick={() => toggleStatus("ativos")}
          />
          <SummaryCard
            icon={KeyRound}
            label="Sem credencial"
            value={counts.semCredencial}
            hint={
              counts.semCredencial ? "não conectam ainda" : "tudo cadastrado"
            }
            tone="warning"
            active={filters.status === "sem-credencial"}
            onClick={() => toggleStatus("sem-credencial")}
          />
          <SummaryCard
            icon={PencilLine}
            label="Escrita liberada"
            value={counts.escrita}
            hint={counts.escrita ? "podem alterar o Fluig" : "todos só leitura"}
            tone="warning"
            active={filters.status === "escrita"}
            onClick={() => toggleStatus("escrita")}
          />
        </div>
      )}

      {environments.length > 0 && (
      <section className="space-y-3 rounded-xl bg-surface p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-56 flex-1">
          <span className="sr-only">Buscar ambientes</span>
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
            aria-hidden
          />
          <input
            type="search"
            value={filters.query}
            onChange={(e) => set("query", e.target.value)}
            placeholder="Buscar por nome, endereço ou workspace"
            className="h-9 w-full rounded-lg bg-surface-2 pr-3 pl-9 text-sm ring-1 ring-transparent outline-none transition placeholder:text-muted focus:ring-accent"
          />
        </label>
        {multiClient && (
          <select
            value={filters.client}
            onChange={(e) => set("client", e.target.value)}
            aria-label="Workspace"
            className={cn(selectClass(filters.client !== "todos"), "max-w-60")}
          >
            <option value="todos">Todos os workspaces</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
        {environments.some((e) => e.environment_kind !== undefined) && (
          <select
            value={filters.kind}
            onChange={(e) => set("kind", e.target.value as EnvironmentKind | "todos")}
            aria-label="Tipo do ambiente"
            className={selectClass(filters.kind !== "todos")}
          >
            <option value="todos">Clientes e testes</option>
            <option value="cliente">Só clientes</option>
            <option value="teste">Só testes TOTVS</option>
          </select>
        )}
        {usedAuth.length > 1 && (
          <select
            value={filters.auth}
            onChange={(e) => set("auth", e.target.value as AuthType | "todas")}
            aria-label="Autenticação"
            className={selectClass(filters.auth !== "todas")}
          >
            <option value="todas">Qualquer autenticação</option>
            {usedAuth.map((t) => (
              <option key={t} value={t}>
                {SHORT_AUTH[t]}
              </option>
            ))}
          </select>
        )}
        {filtering && (
          <button
            type="button"
            onClick={() => setFilters(EMPTY_FILTERS)}
            className="inline-flex h-9 items-center gap-1 rounded-lg px-2.5 text-sm text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
          >
            <X className="size-3.5" aria-hidden />
            Limpar filtros
          </button>
        )}
        <button
          type="button"
          onClick={() => setDrawer({ kind: "novo" })}
          className="ml-auto inline-flex h-9 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition active:scale-[0.98] hover:opacity-90"
        >
          <Plus className="size-4" aria-hidden />
          Novo ambiente
        </button>
      </div>

      {filtering && (
        <p className="text-xs text-muted">
          Mostrando <strong className="text-foreground tabular-nums">{filtered.length}</strong> de{" "}
          {countLabel(environments.length, "ambiente", "ambientes")}
        </p>
      )}

      {toggleError && (
        <p
          role="alert"
          className="flex items-center justify-between gap-3 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger"
        >
          {toggleError}
          <button
            type="button"
            onClick={() => setToggleError(null)}
            aria-label="Fechar aviso"
            className="rounded p-0.5 hover:bg-danger/10"
          >
            <X className="size-4" aria-hidden />
          </button>
        </p>
      )}

      {filtered.length === 0 ? (
        <div className="py-10 text-center">
          <Search className="mx-auto size-6 text-muted" aria-hidden />
          <p className="mt-2 font-medium">Nenhum ambiente com estes filtros</p>
          <p className="mt-1 text-sm text-muted">Troque a busca, o workspace ou a situação.</p>
          <button
            type="button"
            onClick={() => setFilters(EMPTY_FILTERS)}
            className="mt-3 text-sm font-medium text-accent hover:underline"
          >
            Limpar filtros
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          {grouped && !filtering && groups.length > 1 && (
            <div className="flex items-center justify-between gap-2 px-1">
              <p className="text-xs text-muted">
                {countLabel(groups.length, "workspace", "workspaces")} · clique num
                workspace para ver os ambientes
              </p>
              <ExpandAllToggle
                open={allOpen}
                onChange={(open) =>
                  setExpanded(
                    open ? new Set(groups.map((g) => g.id)) : new Set(),
                  )
                }
              />
            </div>
          )}
          <div className="overflow-hidden rounded-xl ring-1 ring-border/60">
            <table className="w-full text-sm">
              <thead className="sr-only @2xl/main:not-sr-only">
                <tr className="text-left text-xs text-muted">
                  <th className="px-4 py-3 font-medium">Ambiente</th>
                  <th className="hidden px-4 py-3 font-medium @3xl/main:table-cell">
                    Autenticação
                  </th>
                  <th className="hidden px-4 py-3 font-medium @2xl/main:table-cell">
                    Credenciais
                  </th>
                  <th className="hidden px-4 py-3 font-medium @3xl/main:table-cell">
                    Acesso
                  </th>
                  <th className="px-4 py-3 text-right font-medium">Situação</th>
                </tr>
              </thead>
              {groups.map((g) => {
                const open =
                  !grouped ||
                  (filtering
                    ? !hiddenWhileFiltering.has(g.id)
                    : expanded.has(g.id));
                const missing = g.items.filter(missingCredentials).length;
                return (
                  <tbody
                    key={g.id}
                    className={cn(
                      grouped &&
                        "border-t border-border/60 first-of-type:border-t-0",
                    )}
                  >
                    {grouped && (
                      <tr className="bg-surface-2/50">
                        <th colSpan={5} className="p-0 text-left font-normal">
                          <button
                            type="button"
                            onClick={() => toggleGroup(g.id)}
                            aria-expanded={open}
                            className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-surface-2"
                          >
                            <Avatar
                              label={g.name.replace(/\s+-\s+workspace$/i, "")}
                              square
                              className="size-7 rounded-md text-[10px]"
                            />
                            <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                              {g.name}
                            </span>
                            {missing > 0 && (
                              <span className="hidden items-center gap-1 text-xs text-warning @2xl/main:inline-flex">
                                <TriangleAlert
                                  className="size-3.5"
                                  aria-hidden
                                />
                                {missing} sem credencial
                              </span>
                            )}
                            <span className="text-xs text-muted tabular-nums">
                              {countLabel(
                                g.items.length,
                                "ambiente",
                                "ambientes",
                              )}
                            </span>
                            <ChevronDown
                              className={cn(
                                "size-4 text-muted transition-transform",
                                !open && "-rotate-90",
                              )}
                              aria-hidden
                            />
                          </button>
                        </th>
                      </tr>
                    )}
                    {open &&
                      g.items.map((e) => {
                        const selected =
                          drawer?.kind === "editar" && drawer.id === e.id;
                        const inUse = e.id === currentId;
                        return (
                          <tr
                            key={e.id}
                            onClick={() =>
                              setDrawer({
                                kind: "editar",
                                id: e.id,
                                tab: missingCredentials(e)
                                  ? "credenciais"
                                  : "dados",
                              })
                            }
                            className={cn(
                              "cursor-pointer border-t border-border/40 transition-colors hover:bg-accent/5",
                              selected && "bg-accent/10",
                              !e.is_active && "opacity-60",
                            )}
                          >
                            <td className="max-w-0 py-2.5 pr-4 pl-4">
                              <span className="flex min-w-0 items-center gap-2">
                                <button
                                  type="button"
                                  className="truncate text-left font-medium"
                                  aria-label={`Abrir ${e.name}`}
                                >
                                  {e.name}
                                </button>
                                {e.environment_kind === "cliente" && (
                                  <span
                                    title="Ambiente de cliente"
                                    className="inline-flex shrink-0 items-center rounded-full bg-warning/15 px-1.5 py-0.5 text-[10px] font-semibold text-warning"
                                  >
                                    {ENVIRONMENT_KIND_LABELS.cliente}
                                  </span>
                                )}
                                {inUse && (
                                  <span
                                    title="Ambiente selecionado no cabeçalho"
                                    className="inline-flex shrink-0 items-center gap-1 rounded-full bg-accent/12 px-1.5 py-0.5 text-[10px] font-semibold text-accent"
                                  >
                                    <CircleCheck
                                      className="size-3"
                                      aria-hidden
                                    />
                                    Em uso
                                  </span>
                                )}
                              </span>
                              <span
                                className="block truncate font-mono text-xs text-muted"
                                title={e.base_url}
                              >
                                {!grouped &&
                                  multiClient &&
                                  e.workspace_name && (
                                    <span className="mr-1.5 font-sans font-medium text-foreground/80">
                                      {e.workspace_name}
                                    </span>
                                  )}
                                {hostOf(e.base_url)}
                              </span>
                            </td>
                            <td className="hidden px-4 py-2.5 @3xl/main:table-cell">
                              <AuthBadge type={e.auth_type} />
                            </td>
                            <td className="hidden px-4 py-2.5 @2xl/main:table-cell">
                              <CredentialStatus env={e} />
                            </td>
                            <td className="hidden px-4 py-2.5 @3xl/main:table-cell">
                              <AccessStatus write={e.allow_write_methods} />
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              {e.workspace_id &&
                              manageable.has(e.workspace_id) ? (
                                <ActiveToggle
                                  id={e.id}
                                  name={e.name}
                                  active={e.is_active}
                                  onError={setToggleError}
                                />
                              ) : (
                                <span
                                  className={cn(
                                    "inline-flex items-center gap-1.5 text-xs",
                                    e.is_active ? "text-success" : "text-muted",
                                  )}
                                >
                                  <span
                                    className={cn(
                                      "size-2 rounded-full",
                                      e.is_active
                                        ? "bg-success"
                                        : "bg-muted/50",
                                    )}
                                    aria-hidden
                                  />
                                  {e.is_active ? "Ativo" : "Inativo"}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                );
              })}
            </table>
          </div>
        </div>
      )}
      </section>
      )}

      {environments.length === 0 && (
        <section className="rounded-xl bg-surface p-10 text-center shadow-sm">
          <ServerCog className="mx-auto size-8 text-muted" aria-hidden />
          <p className="mt-3 font-medium">Nenhum ambiente cadastrado</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted">
            Cadastre o primeiro ambiente Fluig para testar APIs, importar WSDLs e monitorar.
          </p>
          {adminWorkspaces.length > 0 ? (
            <button
              type="button"
              onClick={() => setDrawer({ kind: "novo" })}
              className="mt-4 inline-flex h-9 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition active:scale-[0.98] hover:opacity-90"
            >
              <Plus className="size-4" aria-hidden />
              Novo ambiente
            </button>
          ) : (
            <p className="mx-auto mt-3 max-w-sm text-xs text-muted">Só owner e admin do workspace cadastram ambientes.</p>
          )}
        </section>
      )}

      {drawer && (
        <div className="fixed inset-0 z-50">
          <div
            aria-hidden
            onClick={close}
            className="absolute inset-0 bg-black/30 animate-fade-in"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={
              drawer.kind === "novo"
                ? "Novo ambiente"
                : `Ambiente ${current?.name ?? ""}`
            }
            className="absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-surface shadow-2xl animate-slide-in-right"
          >
            <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
              <div className="min-w-0">
                <h2 className="truncate text-lg font-semibold tracking-tight">
                  {drawer.kind === "novo" ? "Novo ambiente" : current?.name}
                </h2>
                {current && (
                  <p className="truncate font-mono text-xs text-muted">
                    {current.base_url}
                  </p>
                )}
                {current && (
                  <p className="mt-1 text-xs text-muted">
                    {AUTH_LABELS[current.auth_type]}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={close}
                aria-label="Fechar (Esc)"
                className="rounded-md p-1.5 text-muted hover:bg-surface-2 hover:text-foreground"
              >
                <X className="size-5" aria-hidden />
              </button>
            </div>

            {drawer.kind === "editar" && current && (
              <div className="border-b border-border/60 px-5">
                <Tabs
                  label="Seções do ambiente"
                  items={[
                    { id: "dados" as const, label: "Dados", icon: Server },
                    { id: "credenciais" as const, label: "Credenciais", icon: KeyRound },
                  ]}
                  value={drawer.tab}
                  onChange={(t) => setDrawer({ ...drawer, tab: t })}
                />
              </div>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              {drawer.kind === "novo" && (
                <CreateEnvironmentForm
                  onDone={close}
                  workspaces={adminWorkspaces}
                />
              )}
              {drawer.kind === "editar" &&
                current &&
                drawer.tab === "dados" && (
                  <div className="space-y-8">
                    <EnvironmentEditForm key={current.id} env={current} />
                    <DeleteEnvironment env={current} />
                  </div>
                )}
              {drawer.kind === "editar" &&
                current &&
                drawer.tab === "credenciais" && (
                  <div className="space-y-6">
                    <CredentialsForm key={current.id} env={current} />
                    <PortalAccessForm
                      key={`portal-${current.id}`}
                      env={current}
                      siblings={environments.filter(
                        (e) =>
                          e.id !== current.id &&
                          e.auth_type === "basic" &&
                          e.has_credentials &&
                          hostOf(e.base_url) === hostOf(current.base_url),
                      )}
                    />
                  </div>
                )}
              {drawer.kind === "editar" && !current && (
                <p className="text-sm text-muted">
                  Este ambiente não existe mais.
                </p>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
