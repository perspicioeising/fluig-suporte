import { cn } from "@/lib/utils";

/**
 * Marca do Fluig Hubble: planeta com órbita inclinada e um satélite (observação contínua dos ambientes).
 * Desenho em currentColor; o selo usa as cores da sidebar (chrome) com o ciano TOTVS de destaque,
 * igual nos dois temas. O favicon (src/app/icon.svg) repete o mesmo desenho com cores fixas.
 */
export function BrandMark({ className, size = "md" }: { className?: string; size?: "md" | "lg" }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid shrink-0 place-items-center bg-chrome-2 text-chrome-accent ring-1 ring-chrome-border",
        size === "lg" ? "size-9 rounded-xl" : "size-8 rounded-lg",
        className,
      )}
    >
      <BrandGlyph className={size === "lg" ? "size-6" : "size-5"} />
    </span>
  );
}

/** `gap`: cor do fundo atrás da marca (abre o vão entre órbita e planeta). */
export function BrandGlyph({ className, gap = "var(--chrome-2)" }: { className?: string; gap?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
      <g transform="rotate(-20 12 12)">
        {/* metade de trás da órbita (o planeta a cobre) */}
        <path d="M2 12 A10 3 0 0 1 22 12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity="0.45" />
        <circle cx="12" cy="12" r="5.2" fill="currentColor" />
        {/* metade da frente, por cima do planeta; o traço largo na cor do selo abre um vão no planeta */}
        <path d="M5.5 14.28 A10 3 0 0 0 18.5 14.28" stroke={gap} strokeWidth="2.8" />
        <path d="M2 12 A10 3 0 0 0 22 12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </g>
      <circle cx="20.4" cy="4.2" r="1.4" fill="currentColor" />
    </svg>
  );
}
