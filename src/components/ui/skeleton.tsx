import { cn } from "@/lib/utils";

/** Bloco de carregamento (esqueleto). Prefira isto a spinners: reserva o espaço e evita saltos de layout. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-lg bg-surface-2 motion-reduce:animate-none", className)} />;
}
