"use client";

import { useActionState, useState } from "react";
import { ArrowRightLeft, Check, LoaderCircle, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { deleteWorkspace, transferMember, transferMembers, updateWorkspaceKind, type StaffState } from "../staff-actions";
import { KIND_LABEL } from "../active";
import { ROLE_LABEL, ROLE_ORDER, type MemberRole } from "../members-view";
import type { WorkspaceSummary } from "../queries";

/**
 * Ações da equipe da plataforma direto na tela Workspaces: editar o workspace (nome, tipo,
 * arquivar) e transferir um membro. A visão Pessoas usa as mesmas ações (staff-directory.tsx).
 */

const field =
  "h-9 rounded-lg bg-surface px-2.5 text-sm ring-1 ring-border transition placeholder:text-muted hover:ring-muted/40 focus:ring-2 focus:ring-accent focus:outline-none";
const primary =
  "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-sm font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60";

function Feedback({ state }: { state: StaffState }) {
  if (!state?.message) return null;
  return (
    <p role="status" className={cn("flex items-center gap-1.5 text-xs", state.ok ? "text-success" : "text-danger")}>
      {state.ok && <Check className="size-3.5" aria-hidden />}
      {state.message}
    </p>
  );
}

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button type="button" onClick={onClose} aria-label="Fechar" className="grid size-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface-2">
      <X className="size-4" aria-hidden />
    </button>
  );
}

export function StaffWorkspaceEdit({ workspace, onClose }: { workspace: WorkspaceSummary; onClose: () => void }) {
  const [state, action, pending] = useActionState(updateWorkspaceKind, undefined);
  return (
    <form action={action} className="space-y-2 rounded-xl bg-surface-2/50 p-4 ring-1 ring-accent/30">
      <input type="hidden" name="workspaceId" value={workspace.id} />
      <p className="text-sm font-semibold">Editar workspace</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-56 flex-1 space-y-1 text-xs font-medium">
          Nome
          <input name="name" defaultValue={workspace.name} required className={cn(field, "w-full")} />
        </label>
        <label className="space-y-1 text-xs font-medium">
          Tipo
          <select name="kind" defaultValue={workspace.kind} className={cn(field, "block")}>
            {(["time", "cliente", "pessoal"] as const).map((k) => (
              <option key={k} value={k}>
                {KIND_LABEL[k]}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-xs font-medium">
          Situação
          <select name="archived" defaultValue={workspace.archived ? "sim" : "nao"} className={cn(field, "block")}>
            <option value="nao">Ativo</option>
            <option value="sim">Arquivado</option>
          </select>
        </label>
        <button type="submit" disabled={pending} className={primary}>
          {pending ? <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : <Check className="size-4" aria-hidden />}
          Salvar
        </button>
        <CloseButton onClose={onClose} />
      </div>
      <p className="text-[11px] text-muted">Tipo e arquivamento exigem a migration 0025; sem ela, só o nome é salvo.</p>
      <Feedback state={state} />
    </form>
  );
}

/**
 * Excluir workspace vazio (staff). Só aparece sem membros e sem ambientes; o servidor confere de
 * novo se não sobrou nenhum dado e exige o nome digitado.
 */
export function StaffDeleteWorkspace({ workspace }: { workspace: WorkspaceSummary }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [state, action, pending] = useActionState(deleteWorkspace, undefined);
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-danger transition-colors hover:bg-danger/10"
      >
        <Trash2 className="size-4" aria-hidden />
        Excluir workspace
      </button>
    );
  }
  return (
    <form action={action} className="basis-full space-y-2 rounded-xl bg-danger/5 p-4 ring-1 ring-danger/30">
      <input type="hidden" name="workspaceId" value={workspace.id} />
      <p className="text-sm font-semibold text-danger">Excluir workspace</p>
      <p className="text-xs text-muted">
        Só é possível quando não sobrou nenhum dado: sem membros, ambientes, conversas, histórico, diagnósticos, coleções, WSDLs, avaliações, coletas, avisos ou
        tokens. Os links de convite e a auditoria deste workspace são apagados junto; a exclusão fica registrada na auditoria do seu workspace ativo. Não dá
        para desfazer.
      </p>
      <label className="block space-y-1 text-xs font-medium">
        Para confirmar, digite o nome: <span className="font-mono text-foreground">{workspace.name}</span>
        <input name="confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus autoComplete="off" className={cn(field, "w-full")} />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          disabled={pending || typed.trim() !== workspace.name.trim()}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-danger px-3.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
        >
          {pending ? <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : <Trash2 className="size-4" aria-hidden />}
          Excluir de vez
        </button>
        <button type="button" onClick={() => setOpen(false)} className="h-9 rounded-lg px-3 text-sm text-muted hover:bg-surface-2">
          Cancelar
        </button>
      </div>
      <Feedback state={state} />
    </form>
  );
}

/** Transferência em lote dos membros selecionados (staff). */
export function StaffBulkTransfer({
  workspaceId,
  userIds,
  workspaces,
  onClose,
}: {
  workspaceId: string;
  userIds: string[];
  workspaces: WorkspaceSummary[];
  onClose: () => void;
}) {
  const [state, action, pending] = useActionState(transferMembers, undefined);
  const [mode, setMode] = useState<"mover" | "adicionar">("mover");
  const targets = workspaces.filter((w) => w.id !== workspaceId && !w.archived);
  const n = userIds.length;
  return (
    <form action={action} className="space-y-3 rounded-xl bg-surface-2/50 p-4 ring-1 ring-accent/30">
      <input type="hidden" name="from" value={workspaceId} />
      {userIds.map((id) => (
        <input key={id} type="hidden" name="userId" value={id} />
      ))}
      <p className="text-sm font-semibold">
        {n === 0 ? "Nenhuma pessoa selecionada: marque na lista abaixo" : `Transferir ${n} ${n === 1 ? "pessoa selecionada" : "pessoas selecionadas"}`}
      </p>
      <div className="flex flex-wrap gap-3 text-xs">
        <label className="inline-flex items-center gap-1.5">
          <input type="radio" name="mode" value="mover" checked={mode === "mover"} onChange={() => setMode("mover")} className="accent-[var(--color-accent)]" />
          Mover (saem deste workspace)
        </label>
        <label className="inline-flex items-center gap-1.5">
          <input type="radio" name="mode" value="adicionar" checked={mode === "adicionar"} onChange={() => setMode("adicionar")} className="accent-[var(--color-accent)]" />
          Adicionar (continuam aqui também)
        </label>
      </div>
      {mode === "mover" ? (
        <div className="space-y-1.5 rounded-lg bg-surface p-2.5 text-xs ring-1 ring-border/60">
          <p className="text-muted">
            Cada pessoa leva as conversas do assistente, o histórico REST e SOAP, os diagnósticos, as avaliações, as coleções e os WSDLs dela. Cada uma é
            transferida separadamente: se uma não puder, as outras seguem e a mensagem diz quem ficou e por quê.
          </p>
          <label className="inline-flex items-start gap-1.5 font-medium">
            <input type="checkbox" name="withEnvironments" defaultChecked className="mt-0.5 accent-[var(--color-accent)]" />
            <span>
              Levar também os ambientes que cada pessoa criou
              <span className="block font-normal text-muted">Com credenciais, coletas, avisos e tokens do widget.</span>
            </span>
          </label>
        </div>
      ) : (
        <p className="text-xs text-muted">As pessoas passam a ver o destino e continuam aqui; os dados ficam onde estão.</p>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-56 flex-1 space-y-1 text-xs font-medium">
          Para
          <select name="to" defaultValue="" required className={cn(field, "w-full")}>
            <option value="" disabled>
              Escolha o workspace
            </option>
            {(["time", "cliente", "pessoal"] as const).map((kind) => {
              const list = targets.filter((w) => w.kind === kind);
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
        </label>
        <label className="space-y-1 text-xs font-medium">
          Papel no destino
          <select name="role" defaultValue="manter" className={cn(field, "block")}>
            <option value="manter">Manter o papel de cada um</option>
            {ROLE_ORDER.map((r) => (
              <option key={r} value={r}>
                Todos como {ROLE_LABEL[r]}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" disabled={pending || n === 0} className={primary}>
          {pending ? <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : <ArrowRightLeft className="size-4" aria-hidden />}
          {pending ? "Transferindo..." : "Confirmar"}
        </button>
        <CloseButton onClose={onClose} />
      </div>
      <Feedback state={state} />
    </form>
  );
}

export function StaffMemberTransfer({
  workspaceId,
  member,
  workspaces,
  onClose,
}: {
  workspaceId: string;
  member: { userId: string; role: MemberRole; name: string | null; email: string | null };
  workspaces: WorkspaceSummary[];
  onClose: () => void;
}) {
  const [state, action, pending] = useActionState(transferMember, undefined);
  const [mode, setMode] = useState<"mover" | "adicionar">("mover");
  const targets = workspaces.filter((w) => w.id !== workspaceId && !w.archived);
  return (
    <form action={action} className="basis-full space-y-3 rounded-xl bg-surface-2/50 p-3 ring-1 ring-accent/30">
      <input type="hidden" name="userId" value={member.userId} />
      <input type="hidden" name="from" value={mode === "mover" ? workspaceId : ""} />
      <div className="flex flex-wrap gap-3 text-xs">
        <label className="inline-flex items-center gap-1.5">
          <input type="radio" name="mode" value="mover" checked={mode === "mover"} onChange={() => setMode("mover")} className="accent-[var(--color-accent)]" />
          Mover (sai deste workspace)
        </label>
        <label className="inline-flex items-center gap-1.5">
          <input type="radio" name="mode" value="adicionar" checked={mode === "adicionar"} onChange={() => setMode("adicionar")} className="accent-[var(--color-accent)]" />
          Adicionar (continua aqui também)
        </label>
      </div>
      {mode === "mover" ? (
        <div className="space-y-1.5 rounded-lg bg-surface p-2.5 text-xs ring-1 ring-border/60">
          <p className="text-muted">
            Vão junto: as conversas do assistente, o histórico REST e SOAP, os diagnósticos, as avaliações, as coleções e os WSDLs que a pessoa criou aqui.
            Nada é apagado.
          </p>
          <label className="inline-flex items-start gap-1.5 font-medium">
            <input type="checkbox" name="withEnvironments" defaultChecked className="mt-0.5 accent-[var(--color-accent)]" />
            <span>
              Levar também os ambientes que a pessoa criou
              <span className="block font-normal text-muted">Com credenciais, coletas, avisos e tokens do widget. Quem fica aqui deixa de ver esses ambientes.</span>
            </span>
          </label>
        </div>
      ) : (
        <p className="text-xs text-muted">A pessoa passa a ver o destino e continua aqui; os dados dela ficam onde estão.</p>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-56 flex-1 space-y-1 text-xs font-medium">
          Para
          <select name="to" defaultValue="" required className={cn(field, "w-full")}>
            <option value="" disabled>
              Escolha o workspace
            </option>
            {(["time", "cliente", "pessoal"] as const).map((kind) => {
              const list = targets.filter((w) => w.kind === kind);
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
        </label>
        <label className="space-y-1 text-xs font-medium">
          Papel no destino
          <select name="role" defaultValue={member.role} className={cn(field, "block")}>
            {ROLE_ORDER.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" disabled={pending} className={primary}>
          {pending ? <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : <ArrowRightLeft className="size-4" aria-hidden />}
          Confirmar
        </button>
        <CloseButton onClose={onClose} />
      </div>
      <Feedback state={state} />
    </form>
  );
}
