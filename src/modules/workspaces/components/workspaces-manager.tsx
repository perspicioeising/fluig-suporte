"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRightLeft,
  Building2,
  Link2,
  Check,
  LoaderCircle,
  LogIn,
  Mail,
  MailPlus,
  Pencil,
  Plus,
  Search,
  Server,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { countLabel } from "@/lib/plural";
import { Avatar } from "@/modules/profile/components/avatar";
import { addMember, createWorkspace, joinAsAdmin, removeMember, resendInvite, updateMemberRole } from "../actions";
import { ROLE_HINT, ROLE_LABEL, ROLE_ORDER, ROLE_PLURAL, canRemoveMember, sortMembers, splitClients, type MemberRole } from "../members-view";
import type { MemberRow, WorkspaceSummary } from "../queries";
import type { InviteListItem } from "../invites";
import { KIND_LABEL, type WorkspaceKind } from "../active";
import { TEAM_DEFAULT_DOMAIN } from "../invite-shared";
import { InviteLinkForm, InviteLinkList } from "./invite-links";
import { StaffBulkTransfer, StaffDeleteWorkspace, StaffMemberTransfer, StaffWorkspaceEdit } from "./staff-inline";
import { MoveEnvironmentForm } from "./staff-directory";
import type { StaffEnvironment } from "../staff-queries";

const field =
  "h-10 rounded-lg bg-surface px-3 text-sm ring-1 ring-border transition placeholder:text-muted hover:ring-muted/40 focus:ring-2 focus:ring-accent focus:outline-none";
const primary =
  "inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition active:scale-[0.98] hover:opacity-90 disabled:opacity-60";
const secondary =
  "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-surface-2 px-3 text-sm font-medium text-foreground transition active:scale-[0.98] hover:bg-border/70 disabled:pointer-events-none disabled:opacity-50";
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const ROLE_STYLE: Record<MemberRole, string> = {
  owner: "bg-primary/12 text-primary ring-primary/25",
  admin: "bg-accent/12 text-accent ring-accent/25",
  member: "bg-surface-2 text-foreground ring-border",
  viewer: "bg-surface-2 text-muted ring-border",
};

function Message({ state }: { state: { ok?: boolean; message?: string } | undefined }) {
  if (!state?.message) return null;
  return (
    <p role="status" className={cn("flex items-center gap-1.5 text-xs", state.ok ? "text-success" : "text-danger")}>
      {state.ok && <Check className="size-3.5" aria-hidden />}
      {state.message}
    </p>
  );
}

function RolePill({ role }: { role: MemberRole }) {
  return <span className={cn("inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ring-1", ROLE_STYLE[role])}>{ROLE_LABEL[role]}</span>;
}

function Stat({ icon: Icon, children }: { icon: LucideIcon; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-2.5 py-1 text-xs ring-1 ring-border/60">
      <Icon className="size-3.5 text-accent" aria-hidden />
      {children}
    </span>
  );
}

/** Novo workspace (só admin TOTVS): fica recolhido atrás de um botão na lista. */
function CreateWorkspace({ onClose }: { onClose: () => void }) {
  const [state, action, pending] = useActionState(createWorkspace, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  return (
    <form ref={ref} action={action} className="space-y-2 rounded-xl bg-surface-2/40 p-3 ring-1 ring-accent/30">
      <label htmlFor="new-client" className="text-xs font-medium">
        Nome do novo workspace
      </label>
      <div className="flex gap-2">
        <input id="new-client" name="name" autoFocus placeholder="Ex.: Suporte Prime ou Empresa S.A." className={cn(field, "min-w-0 flex-1")} />
        <button type="submit" disabled={pending} className={primary}>
          {pending ? <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : <Plus className="size-4" aria-hidden />}
          Criar
        </button>
        <button type="button" onClick={onClose} aria-label="Cancelar" className="grid size-10 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface-2">
          <X className="size-4" aria-hidden />
        </button>
      </div>
      <fieldset className="flex flex-wrap gap-3 text-xs">
        <legend className="sr-only">Tipo</legend>
        <label className="inline-flex items-center gap-1.5">
          <input type="radio" name="kind" value="time" defaultChecked className="accent-[var(--color-accent)]" />
          Time TOTVS
        </label>
        <label className="inline-flex items-center gap-1.5">
          <input type="radio" name="kind" value="cliente" className="accent-[var(--color-accent)]" />
          Cliente
        </label>
      </fieldset>
      <p className="text-[11px] text-muted">Depois de criar, convide as pessoas por e-mail ou por link.</p>
      <Message state={state} />
    </form>
  );
}

/**
 * Convidar pessoas: um painel só. Escolhe o papel e a forma: por e-mail (o Supabase manda o
 * convite) ou por link (quem abrir entra; dá para limitar domínio, validade e usos). Os links já
 * criados ficam na aba do link, com a opção de cancelar.
 */
function InvitePanel({
  workspaceId,
  canGrantOwner,
  invites,
  defaultDomain,
  onClose,
}: {
  workspaceId: string;
  canGrantOwner: boolean;
  invites: InviteListItem[] | null;
  defaultDomain: string;
  onClose: () => void;
}) {
  const [state, action, pending] = useActionState(addMember, undefined);
  const ref = useRef<HTMLFormElement>(null);
  const [role, setRole] = useState<MemberRole>("member");
  const [via, setVia] = useState<"email" | "link">("email");
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  // Link não concede owner: owner só por e-mail (e por quem pode conceder).
  const roles = ROLE_ORDER.filter((r) => r !== "owner" || (canGrantOwner && via === "email"));
  const linkRole = role === "owner" ? "admin" : role;
  const activeLinks = (invites ?? []).filter((i) => i.state === "ativo").length;
  const tab = (value: "email" | "link", label: string, Icon: LucideIcon) => (
    <button
      type="button"
      role="tab"
      aria-selected={via === value}
      onClick={() => setVia(value)}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
        via === value ? "bg-surface shadow-sm" : "text-muted hover:text-foreground",
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {label}
    </button>
  );
  return (
    <div className="space-y-4 rounded-xl bg-surface-2/50 p-4 ring-1 ring-border/60">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold">Convidar pessoas</p>
          <p className="text-xs text-muted">Escolha o papel e como convidar. Quem ainda não tem conta cria a senha no primeiro acesso.</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Fechar convite" className="rounded-md p-1 text-muted hover:bg-surface-2 hover:text-foreground">
          <X className="size-4" aria-hidden />
        </button>
      </div>

      <fieldset className="space-y-1.5">
        <legend className="text-xs font-medium">Papel</legend>
        <div className="grid gap-2 @2xl/main:grid-cols-2">
          {roles.map((r) => (
            <label
              key={r}
              className={cn(
                "flex cursor-pointer items-start gap-2.5 rounded-lg bg-surface p-2.5 ring-1 transition-colors",
                (via === "link" ? linkRole : role) === r ? "ring-2 ring-accent" : "ring-border hover:ring-muted/40",
              )}
            >
              <input
                type="radio"
                name="invite-role"
                value={r}
                checked={(via === "link" ? linkRole : role) === r}
                onChange={() => setRole(r)}
                className="mt-0.5 accent-[var(--color-accent)]"
              />
              <span className="min-w-0">
                <span className="block text-sm font-medium">{ROLE_LABEL[r]}</span>
                <span className="block text-xs text-muted">{ROLE_HINT[r]}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="space-y-3">
        <div role="tablist" aria-label="Como convidar" className="inline-flex gap-1 rounded-lg bg-surface-2 p-1">
          {tab("email", "Por e-mail", Mail)}
          {tab("link", activeLinks > 0 ? `Por link (${activeLinks} ativo${activeLinks > 1 ? "s" : ""})` : "Por link", Link2)}
        </div>

        {via === "email" ? (
          <form ref={ref} action={action} className="space-y-3">
            <input type="hidden" name="workspaceId" value={workspaceId} />
            <input type="hidden" name="role" value={role} />
            <div className="space-y-1.5">
              <label htmlFor="invite-email" className="text-xs font-medium">
                E-mail
              </label>
              <input id="invite-email" name="email" type="email" required autoFocus placeholder="nome@empresa.com.br" className={cn(field, "w-full")} />
              <p className="text-[11px] text-muted">A pessoa recebe o convite do Hubble por e-mail. Se já tem conta, entra no workspace na hora.</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" disabled={pending} className={primary}>
                {pending ? <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : <UserPlus className="size-4" aria-hidden />}
                {pending ? "Enviando..." : "Enviar convite"}
              </button>
              <Message state={state} />
            </div>
          </form>
        ) : invites === null ? (
          <p className="rounded-lg bg-surface px-3 py-2 text-xs text-muted">Links de convite ficam disponíveis depois de aplicar a migration 0025 no Supabase.</p>
        ) : (
          <div className="space-y-3">
            <p className="text-[11px] text-muted">
              Um link serve para várias pessoas: copie e mande no chat ou e-mail do time. Quem abrir entra (ou cria a conta) com o papel escolhido. O link aparece uma
              vez só.
            </p>
            <InviteLinkForm workspaceId={workspaceId} role={linkRole as "admin" | "member" | "viewer"} defaultDomain={defaultDomain} />
            <InviteLinkList workspaceId={workspaceId} invites={invites} />
          </div>
        )}
      </div>
    </div>
  );
}

/** Papel do membro: troca na hora, com indicação de salvando e salvo. */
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
        aria-label={`Papel de ${member.name ?? member.email ?? "membro"}`}
        title={locked ? "Só o owner do workspace ou um admin TOTVS mexe no papel de owner" : ROLE_HINT[member.role]}
        className="h-8 cursor-pointer rounded-lg bg-surface px-2 text-xs ring-1 ring-border transition hover:ring-muted/40 focus:ring-2 focus:ring-accent focus:outline-none disabled:cursor-default disabled:opacity-70"
      >
        {ROLE_ORDER.filter((r) => r !== "owner" || canGrantOwner || member.role === "owner").map((r) => (
          <option key={r} value={r}>
            {ROLE_LABEL[r]}
          </option>
        ))}
      </select>
      <span className="w-4" aria-live="polite">
        {pending ? (
          <LoaderCircle className="size-3.5 animate-spin text-muted motion-reduce:animate-none" aria-label="Salvando" />
        ) : state?.ok ? (
          <Check className="size-3.5 text-success" aria-label="Salvo" />
        ) : null}
      </span>
      {state?.message && !state.ok && <span className="text-[11px] text-danger">{state.message}</span>}
    </form>
  );
}

/** Reenviar o convite a quem nunca entrou no app (owner/admin ou equipe da plataforma). */
function ResendInvite({ workspaceId, member }: { workspaceId: string; member: MemberRow }) {
  const [state, action, pending] = useActionState(resendInvite, undefined);
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <input type="hidden" name="userId" value={member.userId} />
      <button
        type="submit"
        disabled={pending || state?.ok}
        title="Manda de novo o e-mail para a pessoa definir a senha"
        className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-accent transition-colors hover:bg-accent/10 disabled:opacity-60"
      >
        {pending ? <LoaderCircle className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden /> : state?.ok ? <Check className="size-3.5" aria-hidden /> : <MailPlus className="size-3.5" aria-hidden />}
        {state?.ok ? "Reenviado" : "Reenviar convite"}
      </button>
      {state?.message && (
        <span role="status" className={cn("max-w-64 text-[11px]", state.ok ? "text-success" : "text-danger")}>
          {state.message}
        </span>
      )}
    </form>
  );
}

/** Remover pede confirmação na própria linha (antes removia no primeiro clique). */
function RemoveMember({ workspaceId, member, isMe }: { workspaceId: string; member: MemberRow; isMe: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const who = isMe ? "você mesmo" : (member.name ?? member.email ?? "este membro");
  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        aria-label={`Remover ${who}`}
        title="Remover do workspace"
        className="grid size-8 place-items-center rounded-lg text-muted transition-colors hover:bg-danger/10 hover:text-danger"
      >
        <Trash2 className="size-4" aria-hidden />
      </button>
    );
  }
  return (
    <form action={removeMember} className="flex items-center gap-1.5">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <input type="hidden" name="userId" value={member.userId} />
      <span className="hidden text-xs text-muted @3xl/main:inline">Remover {isMe ? "você" : "?"}</span>
      <button type="button" onClick={() => setConfirming(false)} className="h-8 rounded-lg px-2 text-xs text-muted hover:bg-surface-2">
        Cancelar
      </button>
      <button type="submit" autoFocus className="h-8 rounded-lg bg-danger px-2.5 text-xs font-medium text-white hover:opacity-90">
        Remover
      </button>
    </form>
  );
}

function ClientRow({ client, selected }: { client: WorkspaceSummary; selected: boolean }) {
  return (
    <li>
      <Link
        href={`/clientes?ws=${client.id}`}
        scroll={false}
        aria-current={selected ? "page" : undefined}
        className={cn(
          "flex items-center gap-3 rounded-lg px-2.5 py-2 transition-colors hover:bg-surface-2",
          selected && "bg-accent/10 ring-1 ring-accent/30 hover:bg-accent/10",
        )}
      >
        <Avatar label={client.name.replace(/\s+-\s+workspace$/i, "")} square className="size-8 text-[11px]" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{client.name}</span>
          <span className="block truncate text-[11px] text-muted">
            {client.archived ? "Arquivado · " : `${KIND_LABEL[client.kind]} · `}
            {countLabel(client.environments, "ambiente", "ambientes")} · {countLabel(client.members, "membro", "membros")}
          </span>
        </span>
        {client.myRole && <RolePill role={client.myRole} />}
      </Link>
    </li>
  );
}

/**
 * Workspaces (times TOTVS e clientes) e quem tem acesso a cada um. Cada pessoa vê só os dela; a
 * equipe da plataforma vê todos.
 * Owner/admin do cliente e admin TOTVS convidam e gerenciam membros; analista TOTVS pode entrar
 * no cliente como admin (fica na auditoria) quando precisar alterar algo.
 */
export function WorkspacesManager({
  workspaces,
  selectedId,
  members,
  invites = null,
  platformRole,
  currentUserId = null,
  staffEnvironments = null,
}: {
  workspaces: WorkspaceSummary[];
  selectedId: string | null;
  members: MemberRow[];
  /** Links de convite do workspace escolhido (null: sem a migration 0025 ou sem permissão). */
  invites?: InviteListItem[] | null;
  platformRole: "analyst" | "admin" | null;
  /** Para marcar "você" na lista de membros. */
  currentUserId?: string | null;
  /** Ambientes do workspace escolhido, para a equipe da plataforma mover (null para os demais). */
  staffEnvironments?: StaffEnvironment[] | null;
}) {
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  // Cliente com só uma pessoa: o convite já abre (o próximo passo natural é chamar alguém).
  const [inviting, setInviting] = useState(members.length <= 1);
  // Outro cliente escolhido: o convite volta ao padrão dele (padrão "ajustar estado durante a renderização").
  // Staff: edição do workspace e transferência de um membro (abertas uma de cada vez).
  const [editing, setEditing] = useState(false);
  const [transferring, setTransferring] = useState<string | null>(null);
  // Staff: seleção para transferir várias pessoas de uma vez.
  const [picked, setPicked] = useState<string[]>([]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [seenClient, setSeenClient] = useState(selectedId);
  if (seenClient !== selectedId) {
    setSeenClient(selectedId);
    setInviting(members.length <= 1);
    setEditing(false);
    setTransferring(null);
    setPicked([]);
    setBulkOpen(false);
  }
  const shown = useMemo(() => {
    const words = norm(query).split(/\s+/).filter(Boolean);
    return workspaces.filter((w) => words.every((x) => norm(w.name).includes(x)));
  }, [workspaces, query]);
  const { mine, others } = useMemo(() => splitClients(shown), [shown]);
  const selected = workspaces.find((w) => w.id === selectedId) ?? null;
  const sorted = useMemo(() => sortMembers(members), [members]);
  // Quem já saiu (depois de transferir) deixa de contar na seleção.
  const chosen = picked.filter((id) => members.some((m) => m.userId === id));
  const togglePick = (id: string) => setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  // Usuário de um cliente só: sem a lista de clientes, vai direto aos membros.
  const singleClient = workspaces.length === 1 && !platformRole;
  const canGrantOwner = platformRole === "admin" || selected?.myRole === "owner";
  const ownerCount = members.filter((m) => m.role === "owner").length;
  const roleCounts = ROLE_ORDER.map((r) => [r, members.filter((m) => m.role === r).length] as const).filter(([, n]) => n > 0);

  return (
    <div className="space-y-4">
      {platformRole && (
        <p className="flex items-start gap-2 rounded-xl bg-accent/8 px-3.5 py-2.5 text-xs">
          <ShieldCheck className="mt-px size-4 shrink-0 text-accent" aria-hidden />
          <span>
            Acesso <strong>{platformRole === "admin" ? "administrador TOTVS" : "analista TOTVS"}</strong>: você vê todos os workspaces. Aqui você edita o workspace (nome, tipo, arquivar), transfere membros e move ambientes; a visão Pessoas lista
            todas as contas. Para alterar ambientes e credenciais por dentro, entre no workspace como admin. Tudo fica na auditoria.
          </span>
        </p>
      )}

      <div className={cn("grid items-start gap-4", !singleClient && "@4xl/main:grid-cols-[20rem_1fr]")}>
        {!singleClient && (
          <aside className="flex flex-col overflow-hidden rounded-2xl bg-surface shadow-sm @4xl/main:sticky @4xl/main:top-20 @4xl/main:max-h-[calc(100dvh-7rem)]">
            {/* Mesmo cartão para título, busca e lista: o topo alinha com o cartão do cliente ao lado. */}
            <div className="space-y-3 border-b border-border/60 p-4">
              <div className="flex h-8 items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">
                  Workspaces <span className="font-normal text-muted">{workspaces.length.toLocaleString("pt-BR")}</span>
                </h2>
                {platformRole === "admin" && !creating && (
                  <button type="button" onClick={() => setCreating(true)} className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-accent hover:bg-accent/10">
                    <Plus className="size-3.5" aria-hidden />
                    Novo workspace
                  </button>
                )}
              </div>
              {creating && <CreateWorkspace onClose={() => setCreating(false)} />}
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Buscar workspace…"
                  aria-label="Buscar workspace"
                  className={cn(field, "h-9 w-full bg-surface-2/40 pl-9")}
                />
              </div>
            </div>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-2 @max-4xl/main:max-h-96">
              {shown.length === 0 && <p className="px-3 py-6 text-center text-sm text-muted">Nenhum workspace com esse nome.</p>}
              {platformRole && mine.length > 0 && others.length > 0 ? (
                <>
                  <ClientGroup title="Você participa" clients={mine} selectedId={selectedId} />
                  <ClientGroup title="Demais workspaces" clients={others} selectedId={selectedId} />
                </>
              ) : (
                <ul className="space-y-0.5">
                  {shown.map((w) => (
                    <ClientRow key={w.id} client={w} selected={w.id === selectedId} />
                  ))}
                </ul>
              )}
            </div>
          </aside>
        )}

        <section className="overflow-hidden rounded-2xl bg-surface shadow-sm">
          {!selected ? (
            <div className="p-10 text-center">
              <Building2 className="mx-auto size-8 text-muted" aria-hidden />
              <p className="mt-3 text-sm text-muted">Escolha um workspace para ver quem tem acesso.</p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-4 bg-linear-to-br from-primary/10 via-transparent to-accent/8 p-5">
                <Avatar label={selected.name.replace(/\s+-\s+workspace$/i, "")} square className="size-12 text-base" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <h2 className="truncate text-lg font-semibold tracking-tight" title={selected.name}>
                    {selected.name}
                  </h2>
                  <div className="flex flex-wrap gap-1.5">
                    <Stat icon={Server}>{countLabel(selected.environments, "ambiente", "ambientes")}</Stat>
                    <Stat icon={Users}>{countLabel(selected.members, "membro", "membros")}</Stat>
                    <Stat icon={Building2}>{selected.archived ? "Arquivado" : KIND_LABEL[selected.kind as WorkspaceKind]}</Stat>
                    {selected.myRole && <Stat icon={ShieldCheck}>Você: {ROLE_LABEL[selected.myRole]}</Stat>}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {platformRole && !editing && (
                    <button type="button" onClick={() => setEditing(true)} className={secondary} title="Renomear, mudar o tipo ou arquivar">
                      <Pencil className="size-4" aria-hidden />
                      Editar workspace
                    </button>
                  )}
                  {platformRole && !selected.myRole && (
                    <form action={joinAsAdmin}>
                      <input type="hidden" name="workspaceId" value={selected.id} />
                      <button type="submit" className={secondary} title="Fica registrado na auditoria do workspace">
                        <LogIn className="size-4" aria-hidden />
                        Entrar como admin
                      </button>
                    </form>
                  )}
                  {selected.canManage && !inviting && (
                    <button type="button" onClick={() => setInviting(true)} className={cn(primary, "h-9")}>
                      <UserPlus className="size-4" aria-hidden />
                      Convidar pessoas
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-4 p-5">
                {platformRole && editing && <StaffWorkspaceEdit key={selected.id} workspace={selected} onClose={() => setEditing(false)} />}
                {platformRole && selected.members === 0 && selected.environments === 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-2/50 px-3.5 py-2.5">
                    <p className="text-xs text-muted">Workspace vazio: sem membros e sem ambientes. Arquive ou exclua.</p>
                    <StaffDeleteWorkspace key={selected.id} workspace={selected} />
                  </div>
                )}
                {selected.canManage && inviting && (
                  <InvitePanel
                    key={selected.id}
                    workspaceId={selected.id}
                    canGrantOwner={canGrantOwner}
                    invites={invites}
                    defaultDomain={selected.kind === "time" ? TEAM_DEFAULT_DOMAIN : ""}
                    onClose={() => setInviting(false)}
                  />
                )}

                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-sm font-semibold">
                    {platformRole && sorted.length > 0 && (
                      <input
                        type="checkbox"
                        aria-label="Selecionar todos"
                        title="Selecionar todos para transferir"
                        checked={chosen.length === sorted.length}
                        onChange={(e) => setPicked(e.currentTarget.checked ? sorted.map((m) => m.userId) : [])}
                        className="size-4 accent-[var(--color-accent)]"
                      />
                    )}
                    Quem tem acesso
                  </h3>
                  {roleCounts.length > 0 && (
                    <p className="text-xs text-muted">{roleCounts.map(([r, n]) => `${n} ${n === 1 ? ROLE_LABEL[r].toLowerCase() : ROLE_PLURAL[r]}`).join(" · ")}</p>
                  )}
                </div>

                {platformRole && (chosen.length > 0 || bulkOpen) && (
                  bulkOpen ? (
                    <StaffBulkTransfer workspaceId={selected.id} userIds={chosen} workspaces={workspaces} onClose={() => setBulkOpen(false)} />
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-accent/8 px-3.5 py-2 ring-1 ring-accent/25">
                      <p className="text-sm">
                        <strong>{chosen.length}</strong> {chosen.length === 1 ? "pessoa selecionada" : "pessoas selecionadas"}
                      </p>
                      <div className="flex gap-2">
                        <button type="button" onClick={() => setPicked([])} className="h-8 rounded-lg px-2.5 text-xs text-muted hover:bg-surface-2">
                          Limpar
                        </button>
                        <button type="button" onClick={() => setBulkOpen(true)} className={cn(primary, "h-8 px-3 text-xs")}>
                          <ArrowRightLeft className="size-3.5" aria-hidden />
                          Transferir selecionadas
                        </button>
                      </div>
                    </div>
                  )
                )}

                {sorted.length === 0 ? (
                  <p className="rounded-xl bg-surface-2/50 py-8 text-center text-sm text-muted">Ninguém ainda. Convide o responsável pelo workspace como owner.</p>
                ) : (
                  <ul className="divide-y divide-border/60 rounded-xl ring-1 ring-border/60">
                    {sorted.map((m) => {
                      const isMe = m.userId === currentUserId;
                      const label = m.name ?? m.email ?? "—";
                      return (
                        <li key={m.userId} className={cn("flex flex-wrap items-center gap-3 px-3.5 py-2.5", isMe && "bg-accent/5", chosen.includes(m.userId) && "bg-accent/8")}>
                          {platformRole && (
                            <input
                              type="checkbox"
                              aria-label={`Selecionar ${label}`}
                              checked={chosen.includes(m.userId)}
                              onChange={() => togglePick(m.userId)}
                              className="size-4 shrink-0 accent-[var(--color-accent)]"
                            />
                          )}
                          <Avatar label={label} className="size-9 text-xs" />
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5">
                              <span className="truncate text-sm font-medium" title={label}>
                                {label}
                              </span>
                              {isMe && <span className="rounded bg-accent/15 px-1.5 text-[10px] font-semibold tracking-wide text-accent uppercase">você</span>}
                              {m.pending && (
                                <span
                                  title="Foi convidada, mas ainda não entrou no app"
                                  className="rounded bg-warning/15 px-1.5 text-[10px] font-semibold tracking-wide text-warning uppercase"
                                >
                                  convite pendente
                                </span>
                              )}
                            </span>
                            <span className="block truncate text-xs text-muted">
                              {m.name && m.email ? `${m.email} · ` : ""}desde {new Date(m.since).toLocaleDateString("pt-BR")}
                            </span>
                          </span>
                          {m.pending && (selected.canManage || platformRole) && <ResendInvite workspaceId={selected.id} member={m} />}
                          {selected.canManage ? (
                            <MemberRoleSelect workspaceId={selected.id} member={m} canGrantOwner={canGrantOwner} />
                          ) : (
                            <RolePill role={m.role} />
                          )}
                          {platformRole && transferring !== m.userId && (
                            <button
                              type="button"
                              onClick={() => setTransferring(m.userId)}
                              aria-label={`Transferir ${label}`}
                              title="Transferir para outro workspace (equipe da plataforma)"
                              className="grid size-8 place-items-center rounded-lg text-muted transition-colors hover:bg-accent/10 hover:text-accent"
                            >
                              <ArrowRightLeft className="size-4" aria-hidden />
                            </button>
                          )}
                          <span className="flex w-8 justify-end">
                            {selected.canManage && canRemoveMember(m, ownerCount, canGrantOwner) && (
                              <RemoveMember workspaceId={selected.id} member={m} isMe={isMe} />
                            )}
                          </span>
                          {platformRole && transferring === m.userId && (
                            <StaffMemberTransfer workspaceId={selected.id} member={m} workspaces={workspaces} onClose={() => setTransferring(null)} />
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}

                {platformRole && staffEnvironments && (
                  <div className="space-y-2">
                    <h3 className="flex items-center gap-2 text-sm font-semibold">
                      <Server className="size-4 text-accent" aria-hidden />
                      Ambientes <span className="font-normal text-muted">{staffEnvironments.length}</span>
                    </h3>
                    {staffEnvironments.length === 0 ? (
                      <p className="rounded-xl bg-surface-2/50 px-3.5 py-2.5 text-xs text-muted">Nenhum ambiente neste workspace.</p>
                    ) : (
                      <div className="divide-y divide-border/50 rounded-xl px-3.5 ring-1 ring-border/60">
                        {staffEnvironments.map((e) => (
                          <MoveEnvironmentForm key={e.id} env={e} workspaces={workspaces} />
                        ))}
                      </div>
                    )}
                    <p className="text-[11px] text-muted">Mover leva as coletas, os avisos, os tokens do widget e as credenciais. Exige a migration 0025.</p>
                  </div>
                )}


                <details className="group rounded-xl bg-surface-2/40 px-3.5 py-2.5 text-sm">
                  <summary className="cursor-pointer text-xs font-medium text-muted select-none group-open:text-foreground">O que cada papel pode fazer</summary>
                  <dl className="mt-2 grid gap-2 @2xl/main:grid-cols-2">
                    {ROLE_ORDER.map((r) => (
                      <div key={r} className="flex items-start gap-2">
                        <dt>
                          <RolePill role={r} />
                        </dt>
                        <dd className="text-xs text-muted">{ROLE_HINT[r]}</dd>
                      </div>
                    ))}
                  </dl>
                </details>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

function ClientGroup({ title, clients, selectedId }: { title: string; clients: WorkspaceSummary[]; selectedId: string | null }) {
  return (
    <div className="space-y-0.5">
      <p className="px-2.5 pt-1 pb-0.5 text-[11px] font-medium tracking-wide text-muted uppercase">
        {title} <span className="font-normal normal-case">({clients.length})</span>
      </p>
      <ul className="space-y-0.5">
        {clients.map((w) => (
          <ClientRow key={w.id} client={w} selected={w.id === selectedId} />
        ))}
      </ul>
    </div>
  );
}
