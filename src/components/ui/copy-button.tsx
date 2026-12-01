"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";

/** Botão de copiar com confirmação visual curta. */
export function CopyButton({ text, label = "Copiar", className, iconOnly = false }: { text: string; label?: string; className?: string; iconOnly?: boolean }) {
  const [done, setDone] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      setTimeout(() => setDone(false), 1400);
    } catch {
      /* sem permissão de clipboard */
    }
  }
  return (
    <button
      type="button"
      onClick={() => void copy()}
      aria-label={iconOnly ? label : undefined}
      title={label}
      className={cn("inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted transition-colors hover:bg-surface-2 hover:text-foreground", className)}
    >
      {done ? <Check className="size-3.5 text-success" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
      {!iconOnly && (done ? "Copiado" : label)}
    </button>
  );
}
