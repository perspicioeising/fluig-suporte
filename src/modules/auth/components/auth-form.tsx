"use client";

import Link from "next/link";
import { useActionState, useState, type ComponentType } from "react";
import { ArrowRight, Eye, EyeOff, LoaderCircle, Lock, Mail, User } from "lucide-react";
import { cn } from "@/lib/utils";
import { login, signup } from "../actions";

type Mode = "login" | "signup";

const inputClass =
  "h-12 w-full rounded-xl bg-surface pl-10 pr-3.5 text-[15px] text-foreground shadow-sm ring-1 ring-border transition placeholder:text-muted/80 hover:ring-muted/40 focus:ring-2 focus:ring-accent focus:outline-none aria-invalid:ring-danger";

/** Alternância Entrar / Criar conta (links reais, para o voltar do navegador funcionar). */
function ModeSwitch({ mode }: { mode: Mode }) {
  const item = (m: Mode, href: string, label: string) => (
    <Link
      href={href}
      aria-current={mode === m ? "page" : undefined}
      className={cn(
        "flex-1 rounded-lg py-2 text-center text-sm font-medium transition-colors",
        mode === m ? "bg-surface text-foreground shadow-sm" : "text-muted hover:text-foreground",
      )}
    >
      {label}
    </Link>
  );
  return (
    <nav aria-label="Acesso" className="flex gap-1 rounded-xl bg-foreground/[0.06] p-1">
      {item("login", "/login", "Entrar")}
      {item("signup", "/signup", "Criar conta")}
    </nav>
  );
}

export function AuthForm({ mode }: { mode: Mode }) {
  const isSignup = mode === "signup";
  const [state, action, pending] = useActionState(isSignup ? signup : login, undefined);

  return (
    <div className="space-y-8 animate-fade-in">
      <ModeSwitch mode={mode} />

      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">{isSignup ? "Crie sua conta" : "Bem-vindo de volta"}</h1>
        <p className="text-sm text-muted">
          {isSignup ? "Use seu e-mail corporativo. Cada conta começa com um workspace próprio." : "Entre para continuar suas investigações."}
        </p>
      </div>

      <form action={action} className="space-y-4" noValidate>
        {isSignup && <Field id="name" label="Nome" icon={User} autoComplete="name" placeholder="Seu nome" errors={state?.errors?.name} />}
        <Field id="email" label="E-mail" type="email" icon={Mail} autoComplete="email" placeholder="nome@totvs.com.br" errors={state?.errors?.email} />
        <PasswordField
          autoComplete={isSignup ? "new-password" : "current-password"}
          errors={state?.errors?.password}
          hint={isSignup ? "Mínimo de 8 caracteres, com letras e números." : undefined}
        />

        {state?.message && (
          <p role="alert" className="rounded-xl bg-danger/10 px-3.5 py-2.5 text-sm text-danger">
            {state.message}
          </p>
        )}

        <button
          type="submit"
          disabled={pending}
          className="group inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-[15px] font-medium text-primary-foreground shadow-sm transition active:scale-[0.99] hover:opacity-90 disabled:opacity-60"
        >
          {pending ? (
            <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
          ) : null}
          {pending ? "Aguarde..." : isSignup ? "Criar conta" : "Entrar"}
          {!pending && <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden />}
        </button>
      </form>
    </div>
  );
}

function Field({
  id,
  label,
  icon: Icon,
  type = "text",
  autoComplete,
  placeholder,
  errors,
}: {
  id: string;
  label: string;
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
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
      <div className="relative">
        <Icon className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted" aria-hidden />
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
      </div>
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
        <Lock className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted" aria-hidden />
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
          className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-xl text-muted hover:text-foreground"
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
