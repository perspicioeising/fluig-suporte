"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Menu } from "lucide-react";
import { NAV_ITEMS } from "../nav-items";
import { toggleMobileOpen, useSidebarState } from "../sidebar-store";
import { SIDEBAR_ID } from "./sidebar";
import { CommandPalette } from "./command-palette";
import { ThemeToggle } from "./theme-toggle";
import { UserMenu } from "./user-menu";
import { NotificationsBell } from "@/modules/notifications/components/notifications-bell";
import { EnvironmentSwitcher } from "@/modules/environments/components/environment-switcher";

/** Título da página atual, com "migalha" para subpáginas (ex.: Catálogo › Detalhe). */
function PageTitle() {
  const pathname = usePathname();
  const item = NAV_ITEMS.find((i) => pathname === i.href || pathname.startsWith(`${i.href}/`));
  if (!item) return null;
  const isChild = pathname !== item.href;

  return (
    <nav aria-label="Você está em" className="flex min-w-0 items-center gap-1.5 text-sm">
      {isChild ? (
        <>
          <Link href={item.href} className="truncate text-muted transition-colors hover:text-foreground">
            {item.label}
          </Link>
          <ChevronRight className="size-3.5 shrink-0 text-muted" aria-hidden />
          <span aria-current="page" className="truncate font-medium">Detalhe</span>
        </>
      ) : (
        <div className="min-w-0">
          <h1 aria-current="page" className="truncate text-[15px] leading-tight font-semibold">{item.label}</h1>
          <p className="hidden truncate text-xs leading-tight text-muted md:block">{item.description}</p>
        </div>
      )}
    </nav>
  );
}

/**
 * Cabeçalho translúcido (o conteúdo passa por trás com desfoque), sem linha divisória.
 * À direita só o essencial: busca, avisos, tema e o menu da conta.
 */
export function AppHeader({ email }: { email: string }) {
  const { mobileOpen } = useSidebarState();

  return (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center gap-3 bg-background/80 px-4 backdrop-blur-md backdrop-saturate-150 md:px-6">
      <button
        type="button"
        onClick={toggleMobileOpen}
        aria-controls={SIDEBAR_ID}
        aria-expanded={mobileOpen}
        aria-label="Abrir menu"
        className="-ml-1.5 rounded-md p-1.5 text-muted hover:bg-surface-2 hover:text-foreground lg:hidden"
      >
        <Menu className="size-5" aria-hidden />
      </button>

      <PageTitle />

      <div className="ml-auto flex items-center gap-1.5">
        <div className="mr-1.5">
          <EnvironmentSwitcher />
        </div>
        <CommandPalette />
        <NotificationsBell />
        <ThemeToggle />
        <div className="ml-1.5">
          <UserMenu email={email} />
        </div>
      </div>
    </header>
  );
}
