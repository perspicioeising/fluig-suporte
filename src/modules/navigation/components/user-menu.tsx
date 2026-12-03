"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { LifeBuoy, LogOut, Settings, Users } from "lucide-react";
import { logout } from "@/modules/auth/actions";

/** Avatar com menu: e-mail, atalhos e sair. Tira do cabeçalho o que não precisa ficar sempre visível. */
export function UserMenu({ email }: { email: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const initial = email.trim().charAt(0).toUpperCase() || "?";

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const item = "flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-sm text-foreground transition-colors hover:bg-surface-2";

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Conta: ${email}`}
        className="grid size-8 place-items-center rounded-full bg-linear-to-br from-primary to-accent text-xs font-semibold text-primary-foreground ring-2 ring-background transition hover:ring-border focus-visible:ring-accent focus-visible:outline-none"
      >
        {initial}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-50 mt-2 w-64 rounded-xl bg-surface p-1.5 text-foreground shadow-xl ring-1 ring-black/5 animate-fade-in">
          <div className="px-2.5 py-2">
            <p className="text-xs text-muted">Conectado como</p>
            <p className="truncate text-sm font-medium" title={email}>{email}</p>
          </div>
          <div className="my-1 h-px bg-surface-2" />
          <Link role="menuitem" href="/ambientes" onClick={() => setOpen(false)} className={item}>
            <Settings className="size-4 text-muted" aria-hidden />
            Ambientes
          </Link>
          <Link role="menuitem" href="/clientes" onClick={() => setOpen(false)} className={item}>
            <Users className="size-4 text-muted" aria-hidden />
            Membros
          </Link>
          <Link role="menuitem" href="/ajuda" onClick={() => setOpen(false)} className={item}>
            <LifeBuoy className="size-4 text-muted" aria-hidden />
            Ajuda
          </Link>
          <div className="my-1 h-px bg-surface-2" />
          <form action={logout}>
            <button role="menuitem" type="submit" className={item}>
              <LogOut className="size-4 text-muted" aria-hidden />
              Sair
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
