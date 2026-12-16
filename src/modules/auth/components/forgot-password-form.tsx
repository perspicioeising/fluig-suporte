"use client";

import Link from "next/link";
import { useActionState } from "react";
import { ArrowLeft, CircleCheck, LoaderCircle, Mail } from "lucide-react";
import { requestPasswordReset } from "../actions";
import { Field } from "./auth-form";

/** Pedido do link de redefinição, para quem não consegue entrar. Mostra o aviso de link vencido quando vem do e-mail. */
export function ForgotPasswordForm({ linkExpired }: { linkExpired: boolean }) {
  const [state, action, pending] = useActionState(requestPasswordReset, undefined);

  return (
    <div className="space-y-8 animate-fade-in">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Esqueceu a senha?</h1>
        <p className="text-sm text-muted">Informe o e-mail da sua conta. Enviamos um link para criar uma nova senha.</p>
      </div>

      {linkExpired && !state?.ok && (
        <p role="alert" className="rounded-xl bg-warning/10 px-3.5 py-2.5 text-sm">
          O link venceu, já foi usado ou foi aberto em outro navegador. Peça um novo abaixo e abra-o no mesmo navegador em que fez o pedido.
        </p>
      )}

      {state?.ok ? (
        <div role="status" className="space-y-4">
          <p className="flex items-start gap-2 rounded-xl bg-success/10 px-3.5 py-3 text-sm">
            <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
            {state.message}
          </p>
          <p className="text-xs text-muted">Não chegou? Confira a caixa de spam e aguarde alguns minutos antes de pedir de novo.</p>
        </div>
      ) : (
        <form action={action} className="space-y-4" noValidate>
          <Field id="email" label="E-mail" type="email" icon={Mail} autoComplete="email" placeholder="nome@totvs.com.br" errors={state?.errors?.email} />
          {state?.message && (
            <p role="alert" className="rounded-xl bg-danger/10 px-3.5 py-2.5 text-sm text-danger">
              {state.message}
            </p>
          )}
          <button
            type="submit"
            disabled={pending}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-[15px] font-medium text-primary-foreground shadow-sm transition hover:opacity-90 active:scale-[0.99] disabled:opacity-60"
          >
            {pending && <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />}
            {pending ? "Enviando..." : "Enviar link"}
          </button>
        </form>
      )}

      <Link href="/login" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden />
        Voltar para entrar
      </Link>
    </div>
  );
}
