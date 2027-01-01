/** Moldura comum dos widgets do Fluig Hubble no Fluig (título e aviso de acesso). */
import type { ReactNode } from "react";
import { ShieldAlert } from "lucide-react";

declare const HUBBLE_URL: string;

export function WidgetFrame({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="space-y-4 p-4">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Fluig Hubble · {title}</h2>
          <p className="text-sm text-muted">{subtitle}</p>
        </div>
        <a href={HUBBLE_URL} target="_blank" rel="noreferrer" className="text-xs text-accent hover:underline">
          Abrir o Fluig Hubble
        </a>
      </header>
      {children}
    </div>
  );
}

export function AdminOnly() {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-xl border-l-4 border-l-warning bg-surface p-4 text-sm shadow-sm">
      <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
      <div>
        <p className="font-medium">Acesso restrito a administradores</p>
        <p className="text-muted">Este widget lê a configuração do Fluig e só funciona para usuários administradores da plataforma.</p>
      </div>
    </div>
  );
}
