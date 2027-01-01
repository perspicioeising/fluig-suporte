"use client";

import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRightLeft, Check, LoaderCircle, Search, Server, UserX, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { Avatar } from "@/modules/profile/components/avatar";
import { moveEnvironment, transferMember, type StaffState } from "../staff-actions";
import { KIND_LABEL, type WorkspaceKind } from "../active";
import { ROLE_LABEL, ROLE_ORDER } from "../members-view";
import { filterStaffUsers, paginate, type UserFilter } from "../staff-view";
import type { StaffDirectory, StaffEnvironment, StaffUser, StaffWorkspace } from "../staff-queries";

const field =
  "h-9 rounded-lg bg-surface px-2.5 text-sm ring-1 ring-border transition placeholder:text-muted hover:ring-muted/40 focus:ring-2 focus:ring-accent focus:outline-none";
const primary =
  "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-sm font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60";

const KIND_STYLE: Record<WorkspaceKind, string> = {
  time: "bg-accent/12 text-accent ring-accent/25",
  cliente: "bg-primary/12 text-primary ring-primary/25",
  pessoal: "bg-surface-2 text-muted ring-border",
};

function Feedback({ state }: { state: StaffState }) {
  if (!state?.message) return null;
  return (
    <p role="status" className={cn("flex items-center gap-1.5 text-xs", state.ok ? "text-success" : "text-danger")}>
      {state.ok && <Check className="size-3.5" aria-hidden />}
      {state.message}
    </p>
  );
}

function Spinner() {
  return <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />;
}

function WorkspaceOptions({ workspaces, exclude = [] }: { workspaces: StaffWorkspace[]; exclude?: string[] }) {
  return (
    <>
      {(["time", "cliente", "pessoal"] as const).map((kind) => {
        const list = workspaces.filter((w) => w.kind === kind && !w.archived && !exclude.includes(w.id));
        if (list.length === 0) return null;
        return (
          <optgroup key={kind} label={KIND_LABEL[kind]}>
            {list.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </optgroup>
        );
      })}
    </>
  );
}

/**
 * Transferir: escolhe o destino, o papel e se a pessoa sai da origem ("mover", levando os dados
 * dela) ou fica nos dois ("adicionar").
 */
function TransferForm({ user, workspaces, byId, onClose }: { user: StaffUser; workspaces: StaffWorkspace[]; byId: Map<string, StaffWorkspace>; onClose: () => void }) {
  const [state, action, pending] = useActionState(transferMember, undefined);
  const [mode, setMode] = useState<"mover" | "adicionar">(user.memberships.length > 0 ? "mover" : "adicionar");
  // Origem sugerida: o workspace pessoal, que é o caso comum ao organizar os times.
  const suggested = user.memberships.find((m) => byId.get(m.workspaceId)?.kind === "pessoal") ?? user.memberships[0];
  return (
    <form action={action} className="mt-2 space-y-3 rounded-xl bg-surface-2/50 p-3 ring-1 ring-border/60">
      <input type="hidden" name="userId" value={user.id} />
      <div className="flex flex-wrap gap-3 text-xs">
        {user.memberships.length > 0 && (
          <label className="inline-flex items-center gap-1.5">
            <input type="radio" name="mode" value="mover" checked={mode === "mover"} onChange={() => setMode("mover")} className="accent-[var(--color-accent)]" />
            Mover (sai da origem)
          </label>
        )}
        <label className="inline-flex items-center gap-1.5">
          <input type="radio" name="mode" value="adicionar" checked={mode === "adicionar"} onChange={() => setMode("adicionar")} className="accent-[var(--color-accent)]" />
          Adicionar (continua onde está)
        </label>
      </div>
      {mode === "mover" ? (
          <div className="space-y-1.5 rounded-lg bg-surface p-2.5 text-xs ring-1 ring-border/60">
            <p className="text-muted">
              Vão junto para o destino: as conversas do assistente, o histórico REST e SOAP, os diagnósticos, as avaliações, as coleções e os WSDLs que a
              pessoa criou na origem. Nada é apagado.
            </p>
            <label className="inline-flex items-start gap-1.5 font-medium">
              <input type="checkbox" name="withEnvironments" defaultChecked className="mt-0.5 accent-[var(--color-accent)]" />
              <span>
                Levar também os ambientes que a pessoa criou
                <span className="block font-normal text-muted">
                  Com coletas do Monitoramento, avisos, tokens do widget e credenciais. Quem fica na origem deixa de ver esses ambientes.
                </span>
              </span>
            </label>
          </div>
        ) : (
          <p className="text-xs text-muted">A pessoa passa a ver o destino e continua com acesso à origem; os dados dela ficam onde estão.</p>
        )}
      <div className="grid gap-2 @3xl/main:grid-cols-[1fr_1fr_10rem_auto]">
        {mode === "mover" ? (
          <label className="space-y-1 text-xs font-medium">
            De
            <select name="from" defaultValue={suggested?.workspaceId} className={cn(field, "w-full")}>
              {user.memberships.map((m) => (
                <option key={m.workspaceId} value={m.workspaceId}>
                  {byId.get(m.workspaceId)?.name ?? "Workspace"} ({ROLE_LABEL[m.role]})
                </option>
              ))}
            </select>
          </label>
        ) : (
          <input type="hidden" name="from" value="" />
        )}
        <label className={cn("space-y-1 text-xs font-medium", mode !== "mover" && "@3xl/main:col-span-2")}>
          Para
          <select name="to" defaultValue="" required className={cn(field, "w-full")}>
            <option value="" disabled>
              Escolha o workspace
            </option>
            <WorkspaceOptions workspaces={workspaces} exclude={mode === "adicionar" ? user.memberships.map((m) => m.workspaceId) : []} />
          </select>
        </label>
        <label className="space-y-1 text-xs font-medium">
          Papel no destino
          <select name="role" defaultValue="member" className={cn(field, "w-full")}>
            {ROLE_ORDER.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-end gap-2">
          <button type="submit" disabled={pending} className={primary}>
            {pending ? <Spinner /> : <ArrowRightLeft className="size-4" aria-hidden />}
            Confirmar
          </button>
          <button type="button" onClick={onClose} aria-label="Fechar" className="grid size-9 place-items-center rounded-lg text-muted hover:bg-surface-2">
            <X className="size-4" aria-hidden />
          </button>
        </div>
      </div>
      <Feedback state={state} />
    </form>
  );
}

function UserRow({ user, workspaces, byId }: { user: StaffUser; workspaces: StaffWorkspace[]; byId: Map<string, StaffWorkspace> }) {
  const [open, setOpen] = useState(false);
  const label = user.name ?? user.email ?? "—";
  return (
    <li className="px-3.5 py-2.5">
      <div className="flex flex-wrap items-center gap-3">
        <Avatar label={label} className="size-9 text-xs" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium" title={label}>
            {label}
          </span>
          <span className="block truncate text-xs text-muted">
            {user.name && user.email ? `${user.email} · ` : ""}desde {new Date(user.createdAt).toLocaleDateString("pt-BR")}
          </span>
        </span>
        <span className="flex flex-wrap gap-1">
          {user.memberships.length === 0 && <span className="text-xs text-warning">Sem workspace</span>}
          {user.memberships.map((m) => {
            const w = byId.get(m.workspaceId);
            return (
              <Link
                key={m.workspaceId}
                href={`/clientes?ws=${m.workspaceId}`}
                className={cn("inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 hover:opacity-80", w ? KIND_STYLE[w.kind] : KIND_STYLE.pessoal, w?.archived && "line-through")}
                title={`${KIND_LABEL[w?.kind ?? "pessoal"]} · ${ROLE_LABEL[m.role]}`}
              >
                {w?.name ?? "Workspace"} · {ROLE_LABEL[m.role]}
              </Link>
            );
          })}
        </span>
        {!open && (
          <button type="button" onClick={() => setOpen(true)} className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-accent hover:bg-accent/10">
            <ArrowRightLeft className="size-3.5" aria-hidden />
            Transferir
          </button>
        )}
      </div>
      {open && <TransferForm user={user} workspaces={workspaces} byId={byId} onClose={() => setOpen(false)} />}
    </li>
  );
}

export function MoveEnvironmentForm({ env, workspaces }: { env: StaffEnvironment; workspaces: StaffWorkspace[] }) {
  const [state, action, pending] = useActionState(moveEnvironment, undefined);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2 py-1.5">
      <input type="hidden" name="environmentId" value={env.id} />
      <Server className="size-3.5 shrink-0 text-muted" aria-hidden />
      <span className="min-w-0 flex-1 truncate text-sm" title={env.name}>
        {env.name}
      </span>
      <select name="to" defaultValue="" required aria-label={`Mover ${env.name} para`} className={cn(field, "h-8 max-w-56 text-xs")}>
        <option value="" disabled>
          Mover para…
        </option>
        <WorkspaceOptions workspaces={workspaces} exclude={[env.workspaceId]} />
      </select>
      <button type="submit" disabled={pending} className="inline-flex h-8 items-center gap-1 rounded-lg bg-surface-2 px-2.5 text-xs font-medium hover:bg-border/70 disabled:opacity-60">
        {pending ? <Spinner /> : <ArrowRightLeft className="size-3.5" aria-hidden />}
        Mover
      </button>
      <span className="basis-full empty:hidden">
        <Feedback state={state} />
      </span>
    </form>
  );
}

const ENV_PAGE = 8;

/**
 * Ambientes do workspace escolhido (staff): acordeão fechado por padrão; com muitos ambientes,
 * mostra 8 e um "Carregar mais", como a lista de conversas do assistente.
 */
export function StaffEnvironmentsPanel({ environments, workspaces }: { environments: StaffEnvironment[]; workspaces: StaffWorkspace[] }) {
  const [visible, setVisible] = useState(ENV_PAGE);
  const rest = environments.length - visible;
  return (
    <CollapsiblePanel
      title="Ambientes"
      icon={Server}
      aside={<span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs text-muted tabular-nums">{environments.length}</span>}
    >
      {environments.length === 0 ? (
        <p className="text-xs text-muted">Nenhum ambiente neste workspace.</p>
      ) : (
        <>
          <p className="text-xs text-muted">Mover leva as coletas do Monitoramento, os avisos, os tokens do widget e as credenciais.</p>
          <div className="divide-y divide-border/50 rounded-xl px-3.5 ring-1 ring-border/60">
            {environments.slice(0, visible).map((e) => (
              <MoveEnvironmentForm key={e.id} env={e} workspaces={workspaces} />
            ))}
          </div>
          {rest > 0 && (
            <button
              type="button"
              onClick={() => setVisible((v) => v + ENV_PAGE)}
              className="h-8 w-full rounded-lg text-xs text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
            >
              Carregar mais ({rest} {rest === 1 ? "restante" : "restantes"})
            </button>
          )}
        </>
      )}
    </CollapsiblePanel>
  );
}

const FILTERS: { value: UserFilter; label: string }[] = [
  { value: "todos", label: "Todas" },
  { value: "sem-time", label: "Fora de time TOTVS" },
  { value: "sem-workspace", label: "Sem workspace" },
];

const PAGE_SIZE = 15;

const select = (on: boolean) =>
  cn("h-9 rounded-lg bg-surface-2 px-2.5 text-sm text-foreground outline-none ring-1 transition focus:ring-accent", on ? "ring-accent/50" : "ring-transparent");

function Kpi({ label, value, hint, tone }: { label: string; value: number; hint: string; tone?: "warning" }) {
  return (
    <div className="rounded-xl bg-surface p-4 shadow-sm">
      <p className="text-sm text-muted">{label}</p>
      <p className={cn("mt-1.5 text-[28px] leading-none font-semibold tracking-tight tabular-nums", tone === "warning" && value > 0 && "text-warning")}>{value}</p>
      <p className="mt-2 text-xs text-muted">{hint}</p>
    </div>
  );
}

/**
 * Visão "Pessoas" da tela Workspaces (só equipe da plataforma), no padrão das Avaliações: números
 * no topo, abas por situação, busca e filtro por workspace, lista paginada e transferência.
 */
export function StaffPeople({ directory }: { directory: StaffDirectory }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<UserFilter>("todos");
  const [workspaceId, setWorkspaceId] = useState("");
  const [page, setPage] = useState(1);
  const byId = useMemo(() => new Map(directory.workspaces.map((w) => [w.id, w])), [directory.workspaces]);
  const count = (f: UserFilter, q = query, ws = workspaceId) => filterStaffUsers(directory.users, byId, q, f, ws || undefined).length;
  const users = useMemo(
    () => filterStaffUsers(directory.users, byId, query, filter, workspaceId || undefined),
    [directory.users, byId, query, filter, workspaceId],
  );
  const shown = paginate(users, page, PAGE_SIZE);
  const total = directory.users.length;
  const outside = count("sem-time", "", "");
  const none = count("sem-workspace", "", "");
  const any = Boolean(query || workspaceId || filter !== "todos");
  const activeWorkspaces = directory.workspaces.filter((w) => !w.archived).sort((x, y) => x.name.localeCompare(y.name, "pt-BR"));

  return (
    <div className="space-y-5">
      <div>
        <p className="text-[11px] font-semibold tracking-wide text-muted uppercase">Equipe da plataforma</p>
        <h1 className="text-2xl font-semibold tracking-tight">Pessoas</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          Todas as contas do Fluig Hubble e em quais workspaces estão. Use Transferir para colocar cada pessoa no workspace do time ou do cliente; mover leva os dados
          dela junto.
        </p>
      </div>

      <div className="grid gap-3 @md/main:grid-cols-2 @4xl/main:grid-cols-4">
        <Kpi label="Contas" value={total} hint="Cadastradas no Fluig Hubble" />
        <Kpi label="Em time TOTVS" value={total - outside} hint="Participam de um workspace de time" />
        <Kpi label="Fora de time" value={outside} hint="Sem workspace de time TOTVS" tone="warning" />
        <Kpi label="Sem workspace" value={none} hint="Não veem nenhum ambiente" tone="warning" />
      </div>

      <section className="space-y-3 rounded-xl bg-surface p-4 shadow-sm">
        <nav className="-mx-1 flex flex-wrap gap-1 border-b border-border/60 pb-2" aria-label="Situação">
          {FILTERS.map((f) => {
            const active = filter === f.value;
            const n = count(f.value);
            return (
              <button
                key={f.value}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setFilter(f.value);
                  setPage(1);
                }}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm transition-colors",
                  active ? "bg-surface-2 font-medium text-foreground" : "text-muted hover:bg-surface-2/60 hover:text-foreground",
                )}
              >
                {f.label}
                <span
                  className={cn(
                    "rounded-full px-1.5 text-[11px] tabular-nums",
                    active ? "bg-primary text-primary-foreground" : "bg-surface-2 text-muted",
                    f.value !== "todos" && n > 0 && !active && "bg-warning/15 text-warning",
                  )}
                >
                  {n}
                </span>
              </button>
            );
          })}
        </nav>

        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-56 flex-1">
            <span className="sr-only">Buscar pessoa</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value.slice(0, 120));
                setPage(1);
              }}
              placeholder="Buscar por nome, e-mail ou workspace"
              className="h-9 w-full rounded-lg bg-surface-2 pr-3 pl-9 text-sm ring-1 ring-transparent outline-none transition placeholder:text-muted focus:ring-accent"
            />
          </label>
          <select
            aria-label="Workspace"
            value={workspaceId}
            onChange={(e) => {
              setWorkspaceId(e.target.value);
              setPage(1);
            }}
            className={select(Boolean(workspaceId))}
          >
            <option value="">Todos os workspaces</option>
            {(["time", "cliente", "pessoal"] as const).map((kind) => {
              const list = activeWorkspaces.filter((w) => w.kind === kind);
              if (list.length === 0) return null;
              return (
                <optgroup key={kind} label={KIND_LABEL[kind]}>
                  {list.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </optgroup>
              );
            })}
          </select>
          {any && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setWorkspaceId("");
                setFilter("todos");
                setPage(1);
              }}
              className="inline-flex h-9 items-center gap-1 rounded-lg px-2.5 text-sm text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
            >
              <X className="size-3.5" aria-hidden />
              Limpar filtros
            </button>
          )}
        </div>

        {users.length === 0 ? (
          <div className="py-10 text-center">
            <UserX className="mx-auto size-6 text-muted" aria-hidden />
            <p className="mt-2 font-medium">Ninguém com estes filtros</p>
            <p className="mt-1 text-sm text-muted">Troque a situação, a busca ou o workspace.</p>
          </div>
        ) : (
          <ul className="divide-y divide-border/60 rounded-xl ring-1 ring-border/60">
            {shown.items.map((u) => (
              <UserRow key={u.id} user={u} workspaces={directory.workspaces} byId={byId} />
            ))}
          </ul>
        )}

        {shown.pages > 1 && (
          <nav className="flex items-center justify-between pt-1 text-sm" aria-label="Páginas">
            <span className="text-muted tabular-nums">
              Página {shown.page} de {shown.pages} · {users.length} {users.length === 1 ? "pessoa" : "pessoas"}
            </span>
            <span className="flex gap-2">
              {shown.page > 1 && (
                <button type="button" onClick={() => setPage(shown.page - 1)} className="rounded-lg bg-surface-2 px-3 py-1.5 hover:bg-border/70">
                  Anterior
                </button>
              )}
              {shown.page < shown.pages && (
                <button type="button" onClick={() => setPage(shown.page + 1)} className="rounded-lg bg-surface-2 px-3 py-1.5 hover:bg-border/70">
                  Próxima
                </button>
              )}
            </span>
          </nav>
        )}
      </section>
    </div>
  );
}
