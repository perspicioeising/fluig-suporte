"use client";

import Link from "next/link";
import { ArrowLeftRight, Server, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { AUTH_LABELS } from "../constants";
import { useEnvironment } from "./environment-context";
import { openEnvironmentSwitcher } from "./environment-switcher";

const DOT = { ok: "bg-success", atencao: "bg-warning", critico: "bg-danger" } as const;

/**
 * Mostra, na tela, em qual ambiente ela está trabalhando (o do cabeçalho) e um atalho para trocar.
 * Substitui os seletores de ambiente que cada tela tinha.
 */
export function CurrentEnvironment({ className, label = "Ambiente" }: { className?: string; label?: string }) {
  const ctx = useEnvironment();
  const env = ctx?.current;
  if (!ctx) return null;
  return (
    <div className={cn("flex min-w-0 items-center gap-2 text-sm", className)}>
      {label && <span className="text-xs font-medium text-muted">{label}</span>}
      {env ? (
        <span className="flex min-w-0 items-center gap-1.5 rounded-lg bg-surface-2 px-2.5 py-1" title={`${env.host} · ${AUTH_LABELS[env.authType]}`}>
          <span className={cn("size-2 shrink-0 rounded-full", env.status ? DOT[env.status] : "bg-border")} aria-hidden />
          <span className="truncate font-medium">{env.name}</span>
          <span className="hidden truncate font-mono text-[11px] text-muted @2xl/main:inline">{env.host}</span>
        </span>
      ) : (
        <span className="text-muted">nenhum</span>
      )}
      <button
        type="button"
        onClick={openEnvironmentSwitcher}
        className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs text-accent transition-colors hover:bg-surface-2"
      >
        <ArrowLeftRight className="size-3.5" aria-hidden />
        Trocar
      </button>
    </div>
  );
}

/** Aviso quando o ambiente do cabeçalho não serve para a tela (ex.: sem acesso ao portal). */
export function EnvironmentRequirement({ title, children, envName }: { title: string; children: React.ReactNode; envName?: string }) {
  return (
    <div className="rounded-xl bg-surface p-8 text-center shadow-sm">
      <TriangleAlert className="mx-auto size-6 text-warning" aria-hidden />
      <p className="mt-2 font-medium">{title}</p>
      <div className="mx-auto mt-1 max-w-lg text-sm text-muted">{children}</div>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <button
          type="button"
          onClick={openEnvironmentSwitcher}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:opacity-90"
        >
          <ArrowLeftRight className="size-4" aria-hidden />
          Trocar ambiente
        </button>
        <Link href="/ambientes" className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-surface-2 px-3.5 text-sm font-medium text-foreground transition active:scale-[0.98] hover:bg-border/70 disabled:pointer-events-none disabled:opacity-50">
          <Server className="size-4" aria-hidden />
          {envName ? `Configurar ${envName}` : "Ir para Ambientes"}
        </Link>
      </div>
    </div>
  );
}
