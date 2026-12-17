import { cn } from "@/lib/utils";
import { avatarHue, initialsOf } from "../display";

/**
 * Avatar com iniciais e cor própria por nome (sempre a mesma para a mesma pessoa ou cliente).
 * A cor vem da classe `avatar-tint` (globals.css), com fundo suave e iniciais no mesmo tom, ajustada
 * para o tema claro e o escuro. Decorativo: o nome aparece ao lado em texto.
 */
export function Avatar({ label, square = false, className }: { label: string; square?: boolean; className?: string }) {
  return (
    <span
      aria-hidden
      style={{ "--avatar-h": avatarHue(label) } as React.CSSProperties}
      className={cn("avatar-tint grid shrink-0 place-items-center font-semibold select-none", square ? "rounded-lg" : "rounded-full", className)}
    >
      {initialsOf(label)}
    </span>
  );
}
