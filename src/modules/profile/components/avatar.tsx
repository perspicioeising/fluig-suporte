import { cn } from "@/lib/utils";
import { initialsOf } from "../display";

/**
 * Avatar com iniciais no degradê da marca (classe `avatar-brand`, globals.css), igual para todos e
 * ajustado ao tema escuro. Decorativo: o nome aparece ao lado em texto.
 */
export function Avatar({ label, square = false, className }: { label: string; square?: boolean; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("avatar-brand grid shrink-0 place-items-center font-semibold select-none", square ? "rounded-lg" : "rounded-full", className)}
    >
      {initialsOf(label)}
    </span>
  );
}
