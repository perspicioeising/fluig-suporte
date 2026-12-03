"use client";

import { LoaderCircle, Sparkles } from "lucide-react";

/**
 * Botão flutuante de chat (canto inferior direito): abre o assistente de qualquer ponto da página,
 * sem rolar até o topo, e restaura o painel minimizado. Usado nas Análises e no detalhe do Catálogo.
 */
export function FloatingChatButton({
  label,
  ariaLabel,
  running = false,
  count = 0,
  onClick,
}: {
  label: string;
  ariaLabel: string;
  running?: boolean;
  /** Mensagens da conversa (mostrado ao restaurar). */
  count?: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      className="fixed right-5 bottom-5 z-40 inline-flex items-center gap-2 rounded-full bg-primary py-2.5 pr-4 pl-3 text-sm font-medium text-primary-foreground shadow-xl ring-1 ring-black/10 transition animate-fade-in hover:opacity-95 active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
    >
      {running ? (
        <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
      ) : (
        <Sparkles className="size-4" aria-hidden />
      )}
      {label}
      {count > 0 && <span className="rounded-full bg-white/20 px-1.5 text-[11px] tabular-nums">{count}</span>}
    </button>
  );
}
