import Link from "next/link";
import { Activity, BookOpen, FileSearch, House, LifeBuoy } from "lucide-react";
import { cn } from "@/lib/utils";
import { BrandMark } from "./brand-mark";

/** Atalhos oferecidos nas páginas de erro (as áreas principais do app). */
const SHORTCUTS = [
  { href: "/catalogo", label: "Catálogo", icon: BookOpen },
  { href: "/analise", label: "Análises", icon: FileSearch },
  { href: "/monitoramento", label: "Monitoramento", icon: Activity },
  { href: "/ajuda", label: "Ajuda", icon: LifeBuoy },
];

/**
 * Página de situação (404, erro inesperado) no visual do Fluig Hubble: o planeta da marca em órbita, o código
 * em destaque, a explicação e as saídas. `inShell` = dentro da área logada (sidebar e cabeçalho já
 * aparecem), então ocupa só a área do conteúdo, sem a marca no topo.
 */
export function StatusPage({
  code,
  title,
  children,
  actions,
  inShell = false,
  showShortcuts = true,
}: {
  code: string;
  title: string;
  children: React.ReactNode;
  actions: React.ReactNode;
  inShell?: boolean;
  showShortcuts?: boolean;
}) {
  return (
    <div
      className={cn(
        "relative isolate flex w-full flex-1 flex-col items-center justify-center overflow-hidden px-6 text-center",
        inShell ? "min-h-[70vh] rounded-2xl py-12" : "min-h-dvh bg-background py-16",
      )}
    >
      <Starfield />
      {!inShell && (
        <Link href="/dashboard" className="absolute top-6 left-6 flex items-center gap-2.5 rounded-lg font-semibold focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none">
          <BrandMark />
          Fluig Hubble
        </Link>
      )}

      <Orbit />

      <p className="mt-6 bg-gradient-to-r from-primary via-accent to-primary bg-clip-text font-mono text-6xl font-bold tracking-tight text-transparent sm:text-7xl">
        {code}
      </p>
      <h1 className="mt-3 text-2xl font-semibold text-balance sm:text-3xl">{title}</h1>
      <div className="mt-3 max-w-xl text-sm leading-relaxed text-pretty text-muted sm:text-base">{children}</div>

      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">{actions}</div>

      {showShortcuts && (
        <nav aria-label="Atalhos" className="mt-10 w-full max-w-xl">
          <p className="text-xs font-medium tracking-wide text-muted uppercase">Ou vá direto para</p>
          <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {SHORTCUTS.map(({ href, label, icon: Icon }) => (
              <li key={href}>
                <Link
                  href={href}
                  className="flex flex-col items-center gap-1.5 rounded-xl bg-surface px-3 py-3 text-sm shadow-sm ring-1 ring-border transition hover:-translate-y-0.5 hover:ring-accent/50 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none motion-reduce:hover:translate-y-0"
                >
                  <Icon className="size-4 text-accent" aria-hidden />
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}

/** Botão principal "Ir para o Início". */
export function HomeLink() {
  return (
    <Link
      href="/dashboard"
      className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground shadow-sm transition hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
    >
      <House className="size-4" aria-hidden />
      Ir para o Início
    </Link>
  );
}

export const secondaryButton =
  "inline-flex h-10 items-center gap-2 rounded-lg bg-surface px-4 text-sm font-medium shadow-sm ring-1 ring-border transition hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none";

/** O planeta da marca, grande, com a órbita inclinada e um satélite que flutua. */
function Orbit() {
  return (
    <div className="relative size-44 sm:size-52" aria-hidden>
      <div className="absolute inset-6 rounded-full bg-accent/20 blur-3xl" />
      <svg viewBox="0 0 200 200" className="relative size-full overflow-visible animate-hubble-float motion-reduce:animate-none">
        <defs>
          <linearGradient id="hubble-planet" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="var(--accent)" />
            <stop offset="1" stopColor="var(--primary)" />
          </linearGradient>
        </defs>
        <g transform="rotate(-20 100 100)">
          {/* metade de trás da órbita */}
          <path d="M14 100 A86 26 0 0 1 186 100" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" fill="none" opacity="0.4" />
          <circle cx="100" cy="100" r="46" fill="url(#hubble-planet)" />
          <circle cx="84" cy="84" r="14" fill="white" opacity="0.12" />
          {/* metade da frente, com o vão sobre o planeta */}
          <path d="M42 120 A86 26 0 0 0 158 120" stroke="var(--background)" strokeWidth="9" fill="none" />
          <path d="M14 100 A86 26 0 0 0 186 100" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" fill="none" />
        </g>
        {/* satélite fora da órbita */}
        <g className="animate-hubble-orbit [transform-origin:100px_100px] motion-reduce:animate-none">
          <circle cx="172" cy="32" r="6" fill="var(--accent)" />
          <circle cx="172" cy="32" r="12" fill="var(--accent)" opacity="0.15" />
        </g>
      </svg>
    </div>
  );
}

/** Céu estrelado discreto (só gradientes; nada de imagem). */
function Starfield() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 -z-10 opacity-60 [background-image:radial-gradient(circle_at_20%_30%,color-mix(in_oklab,var(--accent)_45%,transparent)_0_1px,transparent_1.5px),radial-gradient(circle_at_75%_20%,color-mix(in_oklab,var(--foreground)_35%,transparent)_0_1px,transparent_1.5px),radial-gradient(circle_at_60%_75%,color-mix(in_oklab,var(--accent)_35%,transparent)_0_1px,transparent_1.5px),radial-gradient(circle_at_35%_85%,color-mix(in_oklab,var(--foreground)_30%,transparent)_0_1px,transparent_1.5px),radial-gradient(ellipse_at_50%_0%,color-mix(in_oklab,var(--primary)_18%,transparent),transparent_60%)] [background-size:180px_180px,240px_240px,210px_210px,260px_260px,100%_100%]"
    />
  );
}
