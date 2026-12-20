"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";

/**
 * Painel lateral do detalhe do Histórico (mesmo visual do painel de Ambientes). O registro aberto
 * fica na URL (?item=); fechar (X, fundo ou Esc) volta para a lista com os mesmos filtros.
 */
export function HistoryDrawer({ closeHref, title, children }: { closeHref: string; title: string; children: React.ReactNode }) {
  const router = useRouter();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && router.replace(closeHref, { scroll: false });
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closeHref, router]);
  return (
    <div className="fixed inset-0 z-50">
      <Link href={closeHref} scroll={false} aria-label="Fechar detalhe" tabIndex={-1} className="absolute inset-0 bg-black/30 animate-fade-in" />
      <aside role="dialog" aria-modal="true" aria-label={title} className="absolute inset-y-0 right-0 flex w-full max-w-xl flex-col bg-surface shadow-2xl animate-slide-in-right">
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
          <h2 className="min-w-0 truncate text-lg font-semibold tracking-tight">{title}</h2>
          <Link href={closeHref} scroll={false} aria-label="Fechar (Esc)" className="rounded-md p-1.5 text-muted hover:bg-surface-2 hover:text-foreground">
            <X className="size-5" aria-hidden />
          </Link>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pb-6">{children}</div>
      </aside>
    </div>
  );
}
