"use client";

import { useActionState, useState } from "react";
import { CircleCheck, LoaderCircle, Lock, Mail } from "lucide-react";
import { updateProfileName } from "../actions";

/** Dados pessoais: nome editável e e-mail (login) só para leitura. */
export function ProfileNameForm({ fullName, email }: { fullName: string | null; email: string }) {
  const [state, action, pending] = useActionState(updateProfileName, undefined);
  const initial = fullName ?? "";
  const [value, setValue] = useState(initial);
  const changed = value.replace(/\s+/g, " ").trim() !== initial.trim();
  const nameError = state?.errors?.name;

  return (
    <form action={action} className="flex flex-1 flex-col gap-4" noValidate>
      <div className="space-y-1.5">
        <label htmlFor="profile-name" className="text-sm font-medium">
          Nome
        </label>
        <input
          id="profile-name"
          name="name"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoComplete="name"
          maxLength={80}
          placeholder="Como você quer ser chamado"
          aria-invalid={nameError ? true : undefined}
          aria-describedby={nameError ? "profile-name-error" : "profile-name-hint"}
          className="h-11 w-full rounded-lg bg-surface px-3 text-sm ring-1 ring-border transition placeholder:text-muted hover:ring-muted/40 focus:ring-2 focus:ring-accent focus:outline-none aria-invalid:ring-danger"
        />
        {nameError ? (
          <p id="profile-name-error" className="text-xs text-danger">
            {nameError.join(" ")}
          </p>
        ) : (
          <p id="profile-name-hint" className="text-xs text-muted">
            Aparece no cabeçalho, no menu da conta e para os membros do seu workspace.
          </p>
        )}
      </div>

      <div className="space-y-1.5">
        <span id="profile-email-label" className="text-sm font-medium">
          E-mail
        </span>
        <div
          aria-labelledby="profile-email-label"
          className="flex h-11 items-center gap-2.5 rounded-lg bg-surface-2/60 px-3 text-sm ring-1 ring-border/60"
        >
          <Mail className="size-4 shrink-0 text-muted" aria-hidden />
          <span className="min-w-0 flex-1 truncate" title={email}>
            {email || "—"}
          </span>
          <Lock className="size-3.5 shrink-0 text-muted" aria-label="Somente leitura" />
        </div>
        <p className="text-xs text-muted">É o seu login no Fluig Hubble e não pode ser alterado por aqui.</p>
      </div>

      {state?.message &&
        (state.ok ? (
          <p role="status" className="flex items-start gap-2 rounded-lg bg-success/10 px-3 py-2.5 text-sm">
            <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
            {state.message}
          </p>
        ) : (
          <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2.5 text-sm text-danger">
            {state.message}
          </p>
        ))}

      <button
        type="submit"
        disabled={pending || !changed}
        className="mt-auto inline-flex h-11 items-center justify-center gap-2 self-start rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
      >
        {pending && <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />}
        {pending ? "Salvando..." : "Salvar nome"}
      </button>
    </form>
  );
}
