import { Users } from "lucide-react";

/** Conta sem workspace (ex.: e-mail TOTVS cadastrado sem convite): explica como entrar no time. */
export function NoWorkspaceNotice() {
  return (
    <div role="status" className="mb-5 flex items-start gap-3 rounded-2xl bg-accent/8 px-4 py-3 ring-1 ring-accent/25">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent/12 text-accent">
        <Users className="size-4" aria-hidden />
      </span>
      <div className="space-y-0.5 text-sm">
        <p className="font-medium">Você ainda não participa de nenhum workspace</p>
        <p className="text-muted">
          Peça ao admin do seu time (ou do cliente) o link de convite. Ao abrir o link, você entra no workspace e passa a ver os ambientes dele.
        </p>
      </div>
    </div>
  );
}
