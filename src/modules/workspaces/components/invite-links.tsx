"use client";

import { useActionState, useState } from "react";
import { Check, Copy, Link2, LoaderCircle, Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { createInvite, revokeInvite } from "../actions";
import { ROLE_HINT, ROLE_LABEL } from "../members-view";
import { INVITE_DAYS } from "../invite-shared";
import type { InviteListItem } from "../invites";

const field =
  "h-9 rounded-lg bg-surface px-2.5 text-sm ring-1 ring-border transition placeholder:text-muted hover:ring-muted/40 focus:ring-2 focus:ring-accent focus:outline-none";

const STATE_STYLE: Record<InviteListItem["state"], string> = {
  ativo: "bg-success/12 text-success ring-success/25",
  expirado: "bg-surface-2 text-muted ring-border",
  esgotado: "bg-surface-2 text-muted ring-border",
  revogado: "bg-danger/10 text-danger ring-danger/25",
};
const STATE_LABEL: Record<InviteListItem["state"], string> = { ativo: "Ativo", expirado: "Vencido", esgotado: "Esgotado", revogado: "Cancelado" };

function CopyLink({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-2 rounded-lg bg-success/8 p-2 ring-1 ring-success/25">
      <input readOnly value={link} aria-label="Link de convite" onFocus={(e) => e.currentTarget.select()} className={cn(field, "min-w-0 flex-1 font-mono text-xs")} />
      <button
        type="button"
        onClick={async () => {
          await navigator.clipboard.writeText(link);
          setCopied(true);
        }}
        className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground hover:opacity-90"
      >
        {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
        {copied ? "Copiado" : "Copiar"}
      </button>
    </div>
  );
}

function CreateInviteForm({ workspaceId, defaultDomain, onClose }: { workspaceId: string; defaultDomain: string; onClose: () => void }) {
  const [state, action, pending] = useActionState(createInvite, undefined);
  return (
    <div className="space-y-3 rounded-xl bg-surface-2/50 p-4 ring-1 ring-border/60">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold">Novo link de convite</p>
          <p className="text-xs text-muted">Quem abrir o link entra neste workspace com o papel escolhido. Sem conta, cria a conta pelo próprio link.</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-md p-1 text-muted hover:bg-surface-2 hover:text-foreground">
          <X className="size-4" aria-hidden />
        </button>
      </div>
      <form action={action} className="grid gap-3 @2xl/main:grid-cols-2">
        <input type="hidden" name="workspaceId" value={workspaceId} />
        <label className="space-y-1 text-xs font-medium">
          Papel
          <select name="role" defaultValue="member" className={cn(field, "w-full")}>
            {(["member", "viewer", "admin"] as const).map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]} · {ROLE_HINT[r]}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-xs font-medium">
          Validade
          <select name="days" defaultValue="7" className={cn(field, "w-full")}>
            {INVITE_DAYS.map((d) => (
              <option key={d} value={d}>
                {d === 1 ? "1 dia" : `${d} dias`}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-xs font-medium">
          Só e-mails do domínio <span className="font-normal text-muted">(opcional; vale para subdomínios)</span>
          <input name="domain" defaultValue={defaultDomain} placeholder="empresa.com.br" className={cn(field, "w-full")} />
        </label>
        <label className="space-y-1 text-xs font-medium">
          Limite de usos <span className="font-normal text-muted">(opcional)</span>
          <input name="maxUses" type="number" min={1} max={500} placeholder="Sem limite" className={cn(field, "w-full")} />
        </label>
        <div className="flex flex-wrap items-center gap-3 @2xl/main:col-span-2">
          <button
            type="submit"
            disabled={pending}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60"
          >
            {pending ? <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : <Link2 className="size-4" aria-hidden />}
            Gerar link
          </button>
          {state?.message && (
            <p role="status" className={cn("text-xs", state.ok ? "text-success" : "text-danger")}>
              {state.message}
            </p>
          )}
        </div>
      </form>
      {state?.link && <CopyLink link={state.link} />}
    </div>
  );
}

/**
 * Links de convite do workspace (owner/admin e admin TOTVS). O link aparece uma vez, na criação;
 * a lista mostra só o começo do token, o papel, a validade e os usos.
 */
export function InviteLinks({ workspaceId, invites, defaultDomain }: { workspaceId: string; invites: InviteListItem[] | null; defaultDomain: string }) {
  const [creating, setCreating] = useState(false);
  if (invites === null) {
    return <p className="rounded-xl bg-surface-2/50 px-3.5 py-2.5 text-xs text-muted">Links de convite ficam disponíveis depois de aplicar a migration 0025 no Supabase.</p>;
  }
  const active = invites.filter((i) => i.state === "ativo");
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">
          Links de convite <span className="font-normal text-muted">{active.length > 0 ? `${active.length} ativo${active.length > 1 ? "s" : ""}` : ""}</span>
        </h3>
        {!creating && (
          <button type="button" onClick={() => setCreating(true)} className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-accent hover:bg-accent/10">
            <Plus className="size-3.5" aria-hidden />
            Novo link
          </button>
        )}
      </div>
      {creating && <CreateInviteForm workspaceId={workspaceId} defaultDomain={defaultDomain} onClose={() => setCreating(false)} />}
      {invites.length > 0 && (
        <ul className="divide-y divide-border/60 rounded-xl ring-1 ring-border/60">
          {invites.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center gap-3 px-3.5 py-2 text-xs">
              <span className={cn("inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ring-1", STATE_STYLE[i.state])}>{STATE_LABEL[i.state]}</span>
              <code className="font-mono text-muted">{i.prefix}…</code>
              <span className="min-w-0 flex-1 text-muted">
                {ROLE_LABEL[i.role]} · {i.domain ? `@${i.domain}` : "qualquer e-mail"} · {i.maxUses ? `${i.uses}/${i.maxUses} usos` : `${i.uses} uso${i.uses === 1 ? "" : "s"}`} · até{" "}
                {new Date(i.expiresAt).toLocaleDateString("pt-BR")}
              </span>
              {i.state === "ativo" && (
                <form action={revokeInvite}>
                  <input type="hidden" name="workspaceId" value={workspaceId} />
                  <input type="hidden" name="inviteId" value={i.id} />
                  <button type="submit" className="h-7 rounded-lg px-2 text-xs text-danger hover:bg-danger/10">
                    Cancelar
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
