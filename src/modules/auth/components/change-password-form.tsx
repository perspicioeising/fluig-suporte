"use client";

import { useActionState, useEffect, useRef } from "react";
import { CircleCheck, LoaderCircle } from "lucide-react";
import { changePassword } from "../actions";
import { PASSWORD_HINT } from "../schemas";
import { PasswordInput } from "./password-input";

/** Troca de senha de quem está logado: pede a senha atual, a nova e a confirmação. */
export function ChangePasswordForm() {
  const [state, action, pending] = useActionState(changePassword, undefined);
  const formRef = useRef<HTMLFormElement>(null);

  // Depois de trocar, limpa os campos (senhas não devem ficar na tela).
  useEffect(() => {
    if (state?.ok) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={action} className="flex flex-1 flex-col gap-4" noValidate>
      <PasswordInput id="current-password" name="currentPassword" label="Senha atual" autoComplete="current-password" errors={state?.errors?.currentPassword} />
      <PasswordInput id="new-password" name="newPassword" label="Nova senha" autoComplete="new-password" hint={PASSWORD_HINT} errors={state?.errors?.newPassword} />
      <PasswordInput id="confirm-password" name="confirm" label="Repita a nova senha" autoComplete="new-password" errors={state?.errors?.confirm} />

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
        disabled={pending}
        className="mt-auto inline-flex h-11 items-center justify-center gap-2 self-start rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
      >
        {pending && <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />}
        {pending ? "Salvando..." : "Alterar senha"}
      </button>
    </form>
  );
}
