"use client";

import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type TabItem<T extends string> = { id: T; label: string; count?: number; icon?: LucideIcon };

/**
 * Abas acessíveis (role=tablist): setas esquerda/direita trocam de aba, Home/End vão às pontas.
 * O conteúdo fica a cargo de quem usa; aqui só a barra. Rola na horizontal em telas estreitas.
 * `segment` é a variante compacta para abas dentro de outra aba (visual diferente da barra principal).
 */
export function Tabs<T extends string>({
  items,
  value,
  onChange,
  label,
  className,
  variant = "line",
}: {
  items: TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  className?: string;
  variant?: "line" | "segment";
}) {
  function onKeyDown(e: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    let next = index;
    if (e.key === "ArrowRight") next = (index + 1) % items.length;
    else if (e.key === "ArrowLeft") next = (index + items.length - 1) % items.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = items.length - 1;
    else return;
    e.preventDefault();
    onChange(items[next].id);
    (e.currentTarget.parentElement?.children[next] as HTMLElement | undefined)?.focus();
  }

  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn(
        "flex gap-1 overflow-x-auto overflow-y-hidden [scrollbar-width:none]",
        variant === "segment" && "w-fit rounded-lg bg-surface-2 p-1",
        className,
      )}
    >
      {items.map(({ id, label: text, count, icon: Icon }, index) => {
        const active = id === value;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(id)}
            onKeyDown={(e) => onKeyDown(e, index)}
            className={cn(
              variant === "segment"
                ? cn(
                    "inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-sm text-muted transition-colors duration-150 hover:text-foreground",
                    active && "bg-surface font-medium text-foreground shadow-sm",
                  )
                : cn(
                    "relative inline-flex shrink-0 items-center gap-1.5 px-3 py-2.5 text-sm text-muted transition-colors duration-150 hover:text-foreground",
                    "after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:origin-center after:scale-x-0 after:rounded-full after:bg-accent after:transition-transform after:duration-200 motion-reduce:after:transition-none",
                    active && "font-medium text-foreground after:scale-x-100",
                  ),
            )}
          >
            {Icon && <Icon className={cn("size-4", active && "text-accent")} aria-hidden />}
            {text}
            {count !== undefined && (
              <span className="rounded-full bg-surface-2 px-1.5 text-[11px] tabular-nums">{count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
