"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Menu } from "lucide-react";
import { NAV_ITEMS } from "../nav-items";
import { toggleMobileOpen, useSidebarState } from "../sidebar-store";
import { SIDEBAR_ID } from "./sidebar";
import { CommandPalette } from "./command-palette";
import { UserMenu, type WorkspaceChoice } from "./user-menu";
import { NotificationsBell } from "@/modules/notifications/components/notifications-bell";
import { EnvironmentSwitcher } from "@/modules/environments/components/environment-switcher";
import { useCatalogBackHref } from "@/modules/catalog/components/catalog-back-link";

/** Título da página atual, com "migalha" para subpáginas (ex.: Catálogo › Detalhe). */
function PageTitle() {
  const pathname = usePathname();
  // Voltar do detalhe da API para o catálogo com os filtros que estavam aplicados.
  const catalogBack = useCatalogBackHref();
  const item = NAV_ITEMS.find((i) => pathname === i.href || pathname.startsWith(`${i.href}/`));
  if (!item) return null;
  const isChild = pathname !== item.href;
  const childLabel = pathname.startsWith("/catalogo/chamada") ? "Chamada livre" : pathname.startsWith("/catalogo/soap") ? "WSDLs SOAP" : "Detalhe";

  return (
    <nav aria-label="Você está em" className="flex min-w-0 items-center gap-1.5 text-sm">
      {isChild ? (
        <>
          <Link href={item.href === "/catalogo" ? catalogBack : item.href} className="truncate text-muted transition-colors hover:text-foreground">
            {item.label}
          </Link>
          <ChevronRight className="size-3.5 shrink-0 text-muted" aria-hidden />
          <span aria-current="page" className="truncate font-medium">{childLabel}</span>
        </>
      ) : (
        <h1 aria-current="page" className="truncate text-base font-semibold tracking-tight">{item.label}</h1>
      )}
    </nav>
  );
}

/**
 * Cabeçalho translúcido (o conteúdo passa por trás com desfoque), sem linha divisória.
 * À esquerda, a página e o ambiente em uso; à direita, busca, avisos e o menu da conta (com o tema).
 */
export function AppHeader({
  email,
  fullName = null,
  staff = false,
  workspaces = [],
  activeWorkspaceId = null,
}: {
  email: string;
  fullName?: string | null;
  staff?: boolean;
  workspaces?: WorkspaceChoice[];
  activeWorkspaceId?: string | null;
}) {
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

      {/* Contexto à esquerda, como migalha: Página / Ambiente (o ambiente vale para todas as telas). */}
      <div className="flex min-w-0 items-center gap-2">
        <PageTitle />
        <span aria-hidden className="hidden text-lg font-light text-border select-none sm:inline">/</span>
        <EnvironmentSwitcher />
      </div>

      <div className="ml-auto flex items-center gap-1">
        <div className="mr-2">
          <CommandPalette />
        </div>
        <NotificationsBell />
        <span aria-hidden className="mx-2 h-5 w-px bg-border" />
        <UserMenu email={email} fullName={fullName} staff={staff} workspaces={workspaces} activeWorkspaceId={activeWorkspaceId} />
      </div>
    </header>
  );
}
