"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Eye, EyeOff, LoaderCircle } from "lucide-react";
import { login, signup } from "../actions";

type Mode = "login" | "signup";

const inputClass =
  "h-11 w-full rounded-lg bg-surface px-3.5 text-sm text-foreground shadow-sm ring-1 ring-black/8 transition placeholder:text-muted focus:ring-2 focus:ring-accent focus:outline-none aria-invalid:ring-danger";

export function AuthForm({ mode }: { mode: Mode }) {
  const isSignup = mode === "signup";
  const [state, action, pending] = useActionState(isSignup ? signup : login, undefined);

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">{isSignup ? "Criar conta" : "Entrar"}</h1>
        <p className="text-sm text-muted">
          {isSignup ? "Use seu e-mail corporativo. Cada conta começa com um workspace próprio." : "Acesse com o e-mail e a senha cadastrados."}
        </p>
      </div>

      <form action={action} className="space-y-4" noValidate>
        {isSignup && <Field id="name" label="Nome" autoComplete="name" errors={state?.errors?.name} />}
        <Field id="email" label="E-mail" type="email" autoComplete="email" placeholder="nome@totvs.com.br" errors={state?.errors?.email} />
        <PasswordField autoComplete={isSignup ? "new-password" : "current-password"} errors={state?.errors?.password} hint={isSignup ? "Mínimo de 8 caracteres, com letras e números." : undefined} />

        {state?.message && (
          <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
            {state.message}
          </p>
        )}

        <button
          type="submit"
          disabled={pending}
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-accent text-sm font-medium text-accent-foreground transition active:scale-[0.99] hover:opacity-90 disabled:opacity-60"
        >
          {pending && <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />}
          {pending ? "Aguarde..." : isSignup ? "Criar conta" : "Entrar"}
        </button>
      </form>

      <p className="text-sm text-muted">
        {isSignup ? "Já tem conta? " : "Ainda não tem conta? "}
        <Link href={isSignup ? "/login" : "/signup"} className="font-medium text-accent hover:underline">
          {isSignup ? "Entrar" : "Criar conta"}
        </Link>
      </p>
    </div>
  );
}

function Field({
  id,
  label,
  type = "text",
  autoComplete,
  placeholder,
  errors,
}: {
  id: string;
  label: string;
  type?: string;
  autoComplete?: string;
  placeholder?: string;
  errors?: string[];
}) {
  const errorId = `${id}-error`;
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        name={id}
        type={type}
        autoComplete={autoComplete}
        placeholder={placeholder}
        aria-invalid={errors ? true : undefined}
        aria-describedby={errors ? errorId : undefined}
        className={inputClass}
      />
      {errors && (
        <p id={errorId} className="text-xs text-danger">
          {errors.join(" ")}
        </p>
      )}
    </div>
  );
}

function PasswordField({ autoComplete, errors, hint }: { autoComplete: string; errors?: string[]; hint?: string }) {
  const [visible, setVisible] = useState(false);
  const describedBy = [errors ? "password-error" : null, hint ? "password-hint" : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className="space-y-1.5">
      <label htmlFor="password" className="text-sm font-medium">
        Senha
      </label>
      <div className="relative">
        <input
          id="password"
          name="password"
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          aria-invalid={errors ? true : undefined}
          aria-describedby={describedBy}
          className={`${inputClass} pr-11`}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
          className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted hover:text-foreground"
        >
          {visible ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
        </button>
      </div>
      {hint && !errors && (
        <p id="password-hint" className="text-xs text-muted">
          {hint}
        </p>
      )}
      {errors && (
        <p id="password-error" className="text-xs text-danger">
          {errors.join(" ")}
        </p>
      )}
    </div>
  );
}
