"use client";

import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRightLeft, Building2, Check, CircleAlert, LoaderCircle, Search, Server, UserCog, Users, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { countLabel } from "@/lib/plural";
import { Avatar } from "@/modules/profile/components/avatar";
import { moveEnvironment, transferMember, updateWorkspaceKind, type StaffState } from "../staff-actions";
import { KIND_LABEL, type WorkspaceKind } from "../active";
import { ROLE_LABEL, ROLE_ORDER } from "../members-view";
import { filterStaffUsers, sortStaffWorkspaces, type UserFilter } from "../staff-view";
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

function MoveEnvironmentForm({ env, workspaces }: { env: StaffEnvironment; workspaces: StaffWorkspace[] }) {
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

function WorkspaceCard({ workspace, environments, workspaces, hasTeams }: { workspace: StaffWorkspace; environments: StaffEnvironment[]; workspaces: StaffWorkspace[]; hasTeams: boolean }) {
  const [state, action, pending] = useActionState(updateWorkspaceKind, undefined);
  return (
    <li className={cn("space-y-2 rounded-xl bg-surface p-3.5 ring-1 ring-border/60 break-inside-avoid", workspace.archived && "opacity-70")}>
      <div className="flex items-center gap-2.5">
        <Avatar label={workspace.name.replace(/\s+-\s+workspace$/i, "")} square className="size-8 text-[11px]" />
        <span className="min-w-0 flex-1">
          <Link href={`/clientes?ws=${workspace.id}`} className="block truncate text-sm font-medium hover:underline" title={workspace.name}>
            {workspace.name}
          </Link>
          <span className="block text-[11px] text-muted">
            {countLabel(workspace.members, "membro", "membros")} · {countLabel(workspace.environments, "ambiente", "ambientes")}
          </span>
        </span>
        <span className={cn("inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ring-1", KIND_STYLE[workspace.kind])}>
          {workspace.archived ? "Arquivado" : KIND_LABEL[workspace.kind]}
        </span>
      </div>
      {/* Renomear funciona sempre; tipo e arquivamento só com a migration 0025. */}
      {(
        <form action={action} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="workspaceId" value={workspace.id} />
          <input name="name" defaultValue={workspace.name} aria-label="Nome do workspace" title="Renomear: edite e clique em Salvar" className={cn(field, "h-8 min-w-0 flex-1 text-xs")} />
          {hasTeams ? (
            <>
              <select name="kind" defaultValue={workspace.kind} aria-label="Tipo" className={cn(field, "h-8 text-xs")}>
                {(["time", "cliente", "pessoal"] as const).map((k) => (
                  <option key={k} value={k}>
                    {KIND_LABEL[k]}
                  </option>
                ))}
              </select>
              <select name="archived" defaultValue={workspace.archived ? "sim" : "nao"} aria-label="Situação" className={cn(field, "h-8 text-xs")}>
                <option value="nao">Ativo</option>
                <option value="sim">Arquivado</option>
              </select>
            </>
          ) : (
            <>
              <input type="hidden" name="kind" value={workspace.kind} />
              <input type="hidden" name="archived" value="nao" />
            </>
          )}
          <button type="submit" disabled={pending} className="inline-flex h-8 items-center gap-1 rounded-lg bg-surface-2 px-2.5 text-xs font-medium hover:bg-border/70 disabled:opacity-60">
            {pending ? <Spinner /> : <Check className="size-3.5" aria-hidden />}
            Salvar
          </button>
          <span className="basis-full empty:hidden">
            <Feedback state={state} />
          </span>
        </form>
      )}
      {hasTeams && environments.length > 0 && (
        <div className="divide-y divide-border/50 border-t border-border/60 pt-1">
          {environments.map((e) => (
            <MoveEnvironmentForm key={e.id} env={e} workspaces={workspaces} />
          ))}
        </div>
      )}
    </li>
  );
}

const FILTERS: { value: UserFilter; label: string }[] = [
  { value: "todos", label: "Todos" },
  { value: "sem-time", label: "Fora de time TOTVS" },
  { value: "sem-workspace", label: "Sem workspace" },
];

/**
 * Organização dos workspaces pela equipe da plataforma: pessoas (transferir entre workspaces) e
 * workspaces (tipo, arquivar e mover ambientes). Tudo fica na auditoria dos workspaces.
 */
export function StaffDirectoryView({ directory }: { directory: StaffDirectory }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<UserFilter>("todos");
  const byId = useMemo(() => new Map(directory.workspaces.map((w) => [w.id, w])), [directory.workspaces]);
  const users = useMemo(() => filterStaffUsers(directory.users, byId, query, filter), [directory.users, byId, query, filter]);
  const workspaces = useMemo(() => sortStaffWorkspaces(directory.workspaces), [directory.workspaces]);

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent/12 text-accent">
          <UserCog className="size-5" aria-hidden />
        </span>
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Usuários e workspaces</h1>
          <p className="text-sm text-muted">
            Coloque cada pessoa no workspace do time ou do cliente, mova os ambientes e arquive os workspaces que ficaram vazios. Nada é apagado e tudo fica
            na auditoria.
          </p>
        </div>
      </div>

      {!directory.hasTeams && (
        <p className="flex items-start gap-2 rounded-xl bg-warning/10 px-3.5 py-2.5 text-sm">
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          Aplique as migrations 0025 e 0026 no Supabase para definir o tipo dos workspaces, arquivar, mover ambientes e mover pessoas com os dados
          delas. Renomear e adicionar pessoas já funcionam.
        </p>
      )}

      <div className="grid items-start gap-5 @6xl/main:grid-cols-[1.1fr_1fr]">
        <section className="overflow-hidden rounded-2xl bg-surface shadow-sm">
          <div className="space-y-3 border-b border-border/60 p-4">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <Users className="size-4 text-accent" aria-hidden />
              Pessoas <span className="font-normal text-muted">{directory.users.length.toLocaleString("pt-BR")}</span>
            </h2>
            <div className="flex flex-wrap gap-2">
              <div className="relative min-w-48 flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Nome, e-mail ou workspace…"
                  aria-label="Buscar pessoa"
                  className={cn(field, "w-full pl-9")}
                />
              </div>
              <div role="radiogroup" aria-label="Filtro" className="flex gap-1 rounded-lg bg-surface-2/60 p-1">
                {FILTERS.map((f) => (
                  <button
                    key={f.value}
                    type="button"
                    role="radio"
                    aria-checked={filter === f.value}
                    onClick={() => setFilter(f.value)}
                    className={cn("rounded-md px-2.5 py-1 text-xs font-medium", filter === f.value ? "bg-surface shadow-sm" : "text-muted hover:text-foreground")}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
          {users.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-muted">Ninguém com esse filtro.</p>
          ) : (
            <ul className="divide-y divide-border/60">
              {users.map((u) => (
                <UserRow key={u.id} user={u} workspaces={directory.workspaces} byId={byId} />
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Building2 className="size-4 text-accent" aria-hidden />
            Workspaces <span className="font-normal text-muted">{directory.workspaces.length.toLocaleString("pt-BR")}</span>
          </h2>
          <ul className="space-y-3">
            {workspaces.map((w) => (
              <WorkspaceCard
                key={w.id}
                workspace={w}
                environments={directory.environments.filter((e) => e.workspaceId === w.id)}
                workspaces={directory.workspaces}
                hasTeams={directory.hasTeams}
              />
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
