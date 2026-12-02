"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Building2, LogIn, Search, UserPlus } from "lucide-react";
import { cn } from "@/lib/utils";
import { addMember, createWorkspace, joinAsAdmin, removeMember, updateMemberRole } from "../actions";
import type { MemberRole, MemberRow, WorkspaceSummary } from "../queries";

const ROLE_LABEL: Record<MemberRole, string> = { owner: "Owner", admin: "Admin", member: "Membro", viewer: "Leitor" };
const ROLE_HINT: Record<MemberRole, string> = {
  owner: "tudo, inclusive conceder owner",
  admin: "gerencia ambientes, credenciais e membros",
  member: "usa as ferramentas",
  viewer: "só consulta",
};
const field = "rounded-lg bg-surface px-3 py-2 text-sm ring-1 ring-border transition placeholder:text-muted focus:ring-2 focus:ring-accent focus:outline-none";
const primary = "inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60";
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function Message({ state }: { state: { ok?: boolean; message?: string } | undefined }) {
  if (!state?.message) return null;
  return <p role="status" className={cn("text-xs", state.ok ? "text-success" : "text-danger")}>{state.message}</p>;
}

function CreateWorkspace() {
  const [state, action, pending] = useActionState(createWorkspace, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  return (
    <form ref={ref} action={action} className="flex flex-wrap items-center gap-2 rounded-xl bg-surface p-3 shadow-sm">
      <Building2 className="size-4 text-accent" aria-hidden />
      <input name="name" placeholder="Nome do novo cliente (empresa)" aria-label="Nome do novo cliente" className={cn(field, "min-w-56 flex-1")} />
      <button type="submit" disabled={pending} className={primary}>{pending ? "Criando..." : "Criar cliente"}</button>
      <div className="w-full"><Message state={state} /></div>
    </form>
  );
}

function InviteForm({ workspaceId, canGrantOwner }: { workspaceId: string; canGrantOwner: boolean }) {
  const [state, action, pending] = useActionState(addMember, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  return (
    <form ref={ref} action={action} className="space-y-2 rounded-lg bg-surface-2/60 p-3">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <div className="flex flex-wrap gap-2">
        <input name="email" type="email" required placeholder="email@empresa.com.br" aria-label="E-mail" className={cn(field, "min-w-56 flex-1")} />
        <select name="role" defaultValue="member" aria-label="Papel" className={field}>
          {(Object.keys(ROLE_LABEL) as MemberRole[])
            .filter((r) => r !== "owner" || canGrantOwner)
            .map((r) => (
              <option key={r} value={r}>{ROLE_LABEL[r]} · {ROLE_HINT[r]}</option>
            ))}
        </select>
        <button type="submit" disabled={pending} className={primary}>
          <UserPlus className="size-4" aria-hidden />
          {pending ? "Enviando..." : "Adicionar"}
        </button>
      </div>
      <p className="text-[11px] text-muted">Quem ainda não tem conta recebe um convite por e-mail e define a senha no primeiro acesso.</p>
      <Message state={state} />
    </form>
  );
}

function MemberRoleSelect({ workspaceId, member, canGrantOwner }: { workspaceId: string; member: MemberRow; canGrantOwner: boolean }) {
  const [state, action, pending] = useActionState(updateMemberRole, undefined);
  const locked = member.role === "owner" && !canGrantOwner;
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <input type="hidden" name="userId" value={member.userId} />
      <select
        name="role"
        defaultValue={member.role}
        disabled={pending || locked}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        aria-label={`Papel de ${member.email ?? "membro"}`}
        className={cn(field, "py-1 text-xs")}
      >
        {(Object.keys(ROLE_LABEL) as MemberRole[])
          .filter((r) => r !== "owner" || canGrantOwner || member.role === "owner")
          .map((r) => (
            <option key={r} value={r}>{ROLE_LABEL[r]}</option>
          ))}
      </select>
      {state?.message && !state.ok && <span className="text-[11px] text-danger">{state.message}</span>}
    </form>
  );
}

/**
 * Clientes (empresas) e quem tem acesso a cada um. Cliente vê só os dele; analista TOTVS vê todos.
 * Owner/admin do cliente e admin TOTVS convidam e gerenciam membros; analista TOTVS pode entrar
 * no cliente como admin (fica na auditoria) quando precisar alterar algo.
 */
export function WorkspacesManager({
  workspaces,
  selectedId,
  members,
  platformRole,
}: {
  workspaces: WorkspaceSummary[];
  selectedId: string | null;
  members: MemberRow[];
  platformRole: "analyst" | "admin" | null;
}) {
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const words = norm(query).split(/\s+/).filter(Boolean);
    return workspaces.filter((w) => words.every((x) => norm(w.name).includes(x)));
  }, [workspaces, query]);
  const selected = workspaces.find((w) => w.id === selectedId) ?? null;
  // Usuário de um cliente só: sem a lista de clientes, vai direto aos membros.
  const singleClient = workspaces.length === 1 && !platformRole;
  const canGrantOwner = platformRole === "admin" || selected?.myRole === "owner";

  return (
    <div className="space-y-4">
      {platformRole && (
        <p className="rounded-lg bg-accent/8 px-3 py-2 text-xs">
          Você é <strong>{platformRole === "admin" ? "administrador TOTVS" : "analista TOTVS"}</strong>: vê todos os clientes em modo leitura.
          Alterações nos ambientes de um cliente exigem entrar nele como admin (fica registrado na auditoria do cliente).
        </p>
      )}
      {platformRole === "admin" && <CreateWorkspace />}

      <div className={cn("grid gap-4", !singleClient && "@4xl/main:grid-cols-[22rem_1fr]")}>
        <section className={cn("space-y-2", singleClient && "hidden")}>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Buscar entre ${workspaces.length} cliente(s)…`}
              aria-label="Buscar cliente"
              className={cn(field, "h-9 w-full pl-9")}
            />
          </div>
          <ul className="max-h-[32rem] space-y-1 overflow-y-auto rounded-xl bg-surface p-1.5 shadow-sm">
            {shown.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">Nenhum cliente.</li>}
            {shown.map((w) => (
              <li key={w.id}>
                <Link
                  href={`/clientes?ws=${w.id}`}
                  scroll={false}
                  aria-current={w.id === selectedId ? "page" : undefined}
                  className={cn("block rounded-lg px-3 py-2 transition-colors hover:bg-surface-2", w.id === selectedId && "bg-surface-2")}
                >
                  <span className="block truncate text-sm font-medium">{w.name}</span>
                  <span className="block text-[11px] text-muted">
                    {w.environments} ambiente(s) · {w.members} membro(s){w.myRole ? ` · você: ${ROLE_LABEL[w.myRole]}` : ""}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="space-y-3 rounded-xl bg-surface p-5 shadow-sm">
          {!selected ? (
            <p className="text-sm text-muted">Escolha um cliente para ver quem tem acesso.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold tracking-tight">{selected.name}</h2>
                  <p className="text-xs text-muted">{selected.environments} ambiente(s) · {selected.members} membro(s)</p>
                </div>
                {platformRole && !selected.myRole && (
                  <form action={joinAsAdmin}>
                    <input type="hidden" name="workspaceId" value={selected.id} />
                    <button type="submit" className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-surface-2 px-3 text-xs font-medium text-foreground transition active:scale-[0.98] hover:bg-border/70 disabled:pointer-events-none disabled:opacity-50" title="Fica registrado na auditoria do cliente">
                      <LogIn className="size-3.5" aria-hidden />
                      Entrar como admin
                    </button>
                  </form>
                )}
              </div>

              {selected.canManage && <InviteForm workspaceId={selected.id} canGrantOwner={canGrantOwner} />}

              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted">
                    <th className="py-2 pr-4 font-medium">Pessoa</th>
                    <th className="py-2 pr-4 font-medium">Papel</th>
                    <th className="py-2 pr-4 font-medium">Desde</th>
                    <th className="py-2" />
                  </tr>
                </thead>
                <tbody>
                  {members.map((m) => (
                    <tr key={m.userId} className="border-t border-border/60">
                      <td className="py-2 pr-4">
                        <span className="block">{m.name ?? m.email ?? "—"}</span>
                        {m.name && <span className="block text-[11px] text-muted">{m.email}</span>}
                      </td>
                      <td className="py-2 pr-4">
                        {selected.canManage ? <MemberRoleSelect workspaceId={selected.id} member={m} canGrantOwner={canGrantOwner} /> : ROLE_LABEL[m.role]}
                      </td>
                      <td className="py-2 pr-4 text-xs text-muted">{new Date(m.since).toLocaleDateString("pt-BR")}</td>
                      <td className="py-2 text-right">
                        {selected.canManage && (m.role !== "owner" || (canGrantOwner && members.filter((x) => x.role === "owner").length > 1)) && (
                          <form action={removeMember}>
                            <input type="hidden" name="workspaceId" value={selected.id} />
                            <input type="hidden" name="userId" value={m.userId} />
                            <button type="submit" className="text-xs text-danger hover:underline">Remover</button>
                          </form>
                        )}
                      </td>
                    </tr>
                  ))}
                  {members.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-sm text-muted">Ninguém ainda. Convide o responsável pelo cliente como owner.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
