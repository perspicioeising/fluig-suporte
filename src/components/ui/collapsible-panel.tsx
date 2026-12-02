"use client";

import { createContext, useContext, useState } from "react";
import { ChevronDown, ChevronsDownUp, ChevronsUpDown, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Grupo de acordeões: define se os cartões começam abertos. "Expandir/recolher todos" troca o
 * valor e remonta o grupo (key), então cada cartão volta a obedecer ao grupo.
 */
const GroupContext = createContext<{ open: boolean } | null>(null);

export function CollapsibleGroup({ open, children }: { open: boolean; children: React.ReactNode }) {
  return <GroupContext.Provider value={{ open }}>{children}</GroupContext.Provider>;
}

/** Botões "Expandir todos" e "Recolher todos" para um grupo de acordeões. */
export function ExpandAllToggle({ onChange, className }: { onChange: (open: boolean) => void; className?: string }) {
  const btn = "inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted transition-colors hover:bg-surface-2 hover:text-foreground";
  return (
    <div className={cn("flex items-center gap-1", className)}>
      <button type="button" onClick={() => onChange(true)} className={btn}>
        <ChevronsUpDown className="size-3.5" aria-hidden />
        Expandir todos
      </button>
      <button type="button" onClick={() => onChange(false)} className={btn}>
        <ChevronsDownUp className="size-3.5" aria-hidden />
        Recolher todos
      </button>
    </div>
  );
}

/**
 * Cartão recolhível (acordeão) com o mesmo visual do `Panel`. O resumo (`aside`) continua visível
 * com o cartão fechado, para a situação ficar clara sem abrir. Usa <details>/<summary> nativos
 * (teclado e leitor de tela já funcionam); o estado é controlado para não reabrir sozinho a cada
 * atualização automática da tela. Dentro de um `CollapsibleGroup`, começa como o grupo mandar.
 */
export function CollapsiblePanel({
  title,
  icon: Icon,
  aside,
  defaultOpen = false,
  children,
}: {
  title: string;
  icon: LucideIcon;
  aside?: React.ReactNode;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const group = useContext(GroupContext);
  const [open, setOpen] = useState(group ? group.open : defaultOpen);
  return (
    <details
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      className="group rounded-xl bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.04),0_1px_6px_rgb(0_0_0/0.03)]"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-5 py-4 transition-colors hover:bg-surface-2/50 [&::-webkit-details-marker]:hidden">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Icon className="size-4 text-accent" aria-hidden />
          {title}
        </h2>
        <span className="flex items-center gap-3">
          {aside}
          <ChevronDown
            className={cn("size-4 text-muted transition-transform duration-200 motion-reduce:transition-none", open && "rotate-180")}
            aria-hidden
          />
        </span>
      </summary>
      <div className="space-y-3 px-5 pb-5">{children}</div>
    </details>
  );
}
