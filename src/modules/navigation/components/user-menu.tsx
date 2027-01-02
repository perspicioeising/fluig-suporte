"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BookOpenCheck, Check, ChevronRight, LifeBuoy, LoaderCircle, LogOut, Moon, Server, Sun, ThumbsUp, UserRound, Users, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { logout } from "@/modules/auth/actions";
import { clearDevtools } from "@/modules/inspector/persistence";
import { displayName, initialsOf } from "@/modules/profile/display";
import { applyThemeAttribute, toggleTheme, useTheme } from "../theme-store";
import { selectWorkspace } from "@/modules/workspaces/actions";
import { KIND_LABEL, type WorkspaceKind } from "@/modules/workspaces/active";

/** Workspace no seletor do menu (só id, nome e tipo). */
export type WorkspaceChoice = { id: string; name: string; kind: WorkspaceKind };

type MenuLink = {
  href: "/ambientes" | "/clientes" | "/conta" | "/ajuda" | "/interno/base-conhecimento" | "/interno/avaliacoes";
  label: string;
  hint: string;
  icon: LucideIcon;
};

const LINKS: MenuLink[] = [
  { href: "/ambientes", label: "Ambientes", hint: "Conexões e credenciais do Fluig", icon: Server },
  { href: "/clientes", label: "Workspaces", hint: "Membros, papéis e links de convite", icon: Users },
  { href: "/conta", label: "Perfil", hint: "Nome, e-mail e senha", icon: UserRound },
  { href: "/ajuda", label: "Ajuda", hint: "Guia de uso do Fluig Hubble", icon: LifeBuoy },
];

/** Só para a equipe da plataforma (private.platform_staff). As páginas também conferem o papel. */
const STAFF_LINKS: MenuLink[] = [
  { href: "/interno/base-conhecimento", label: "Base de conhecimento", hint: "Documentos que o assistente usa", icon: BookOpenCheck },
  { href: "/interno/avaliacoes", label: "Avaliações das respostas", hint: "Revisar o 👍/👎 dos usuários", icon: ThumbsUp },
];

/** Avatar com menu: conta, atalhos e sair. Tira do cabeçalho o que não precisa ficar sempre visível. */
export function UserMenu({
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
  const [open, setOpen] = useState(false);
  const [switching, startSwitch] = useTransition();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const theme = useTheme();
  const isDark = theme === "dark";

  // Em dev, o Strict Mode remonta os componentes; reaplica o tema no <html> (antes no botão do cabeçalho).
  useEffect(() => {
    applyThemeAttribute(theme);
  }, [theme]);
  const name = displayName(fullName, email);
  const initial = initialsOf(name);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    // Foco no primeiro item ao abrir (navegação por teclado).
    menuRef.current?.querySelector<HTMLElement>("[role^=menuitem]")?.focus();
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Setas para cima/baixo percorrem os itens do menu.
  function onMenuKey(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("[role^=menuitem]"));
    const i = items.indexOf(document.activeElement as HTMLElement);
    const next = e.key === "ArrowDown" ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
    items[next]?.focus();
  }

  const item =
    "group flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left text-sm text-foreground outline-none transition-colors hover:bg-surface-2 focus-visible:bg-surface-2";

  const renderLink = ({ href, label, hint, icon: Icon }: MenuLink) => {
    const active = pathname === href || pathname.startsWith(`${href}/`);
    return (
      <Link
        key={href}
        role="menuitem"
        href={href}
        onClick={() => setOpen(false)}
        aria-current={active ? "page" : undefined}
        className={cn(item, active && "bg-surface-2/70")}
      >
        <span
          className={cn(
            "grid size-8 shrink-0 place-items-center rounded-lg bg-surface-2 text-muted transition-colors group-hover:text-accent",
            active && "text-accent",
          )}
        >
          <Icon className="size-4" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{label}</span>
          <span className="block truncate text-xs text-muted">{hint}</span>
        </span>
        <ChevronRight className="size-3.5 shrink-0 text-muted opacity-0 transition group-hover:translate-x-0.5 group-hover:opacity-100" aria-hidden />
      </Link>
    );
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Conta: ${email}`}
        className={cn(
          "avatar-brand grid size-8 place-items-center rounded-full text-xs font-semibold outline-2 outline-offset-2 outline-transparent transition hover:outline-border focus-visible:outline-accent",
          open && "outline-border",
        )}
      >
        {initial}
      </button>
      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Conta"
          onKeyDown={onMenuKey}
          className="absolute right-0 z-50 mt-2 w-72 overflow-hidden rounded-2xl bg-surface text-foreground shadow-2xl ring-1 ring-border/70 animate-fade-in"
        >
          {/* Conta */}
          <div className="flex items-center gap-3 bg-linear-to-br from-primary/12 via-transparent to-accent/10 px-4 py-4">
            <span className="avatar-brand grid size-10 shrink-0 place-items-center rounded-full text-sm font-semibold">
              {initial}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold" title={name}>{name}</span>
              <span className="block truncate text-xs text-muted" title={email}>{email}</span>
            </span>
          </div>

          {workspaces.length > 0 && (
            <div className="border-b border-border/60 p-1.5">
              <p className="px-2 pt-1 pb-1.5 text-[10px] font-semibold tracking-wide text-muted uppercase">
                {workspaces.length > 1 ? "Workspace ativo" : "Workspace"}
              </p>
              <div className="max-h-48 overflow-y-auto">
                {workspaces.map((w) => {
                  const active = w.id === activeWorkspaceId;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      disabled={switching || workspaces.length === 1}
                      onClick={() => {
                        if (active) return;
                        setPendingId(w.id);
                        startSwitch(async () => {
                          await selectWorkspace(w.id);
                          router.refresh();
                        });
                      }}
                      className={cn(item, "py-1 disabled:cursor-default", active && "bg-surface-2/70")}
                    >
                      <span className="grid size-5 shrink-0 place-items-center">
                        {switching && pendingId === w.id ? (
                          <LoaderCircle className="size-3.5 animate-spin text-muted motion-reduce:animate-none" aria-hidden />
                        ) : active ? (
                          <Check className="size-3.5 text-accent" aria-hidden />
                        ) : null}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm" title={w.name}>
                          {w.name}
                        </span>
                        <span className="block text-[11px] text-muted">{KIND_LABEL[w.kind]}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="p-1.5">
            {LINKS.map((link) => renderLink(link))}

            {/* Tema: alterna sem fechar o menu. */}
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={isDark}
              onClick={toggleTheme}
              className={item}
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-2 text-muted transition-colors group-hover:text-accent">
                {isDark ? <Moon className="size-4" aria-hidden /> : <Sun className="size-4" aria-hidden />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium">Tema escuro</span>
                <span className="block truncate text-xs text-muted">{isDark ? "Ligado" : "Desligado"} · fica salvo neste navegador</span>
              </span>
              <span
                aria-hidden
                className={cn("relative h-5 w-9 shrink-0 rounded-full transition-colors", isDark ? "bg-primary" : "bg-border")}
              >
                <span className={cn("absolute top-0.5 size-4 rounded-full bg-white shadow-sm transition-transform", isDark ? "translate-x-4.5" : "translate-x-0.5")} />
              </span>
            </button>
          </div>

          {staff && (
            <div className="border-t border-border/60 p-1.5">
              <p className="px-2 pt-1 pb-1.5 text-[10px] font-semibold tracking-wide text-muted uppercase">Equipe da plataforma</p>
              {STAFF_LINKS.map((link) => renderLink(link))}
            </div>
          )}

          <div className="flex items-center gap-3 border-t border-border/60 px-4 py-2 text-[11px] text-muted">
            <span>
              <kbd className="rounded bg-surface-2 px-1 font-sans ring-1 ring-border/60">Ctrl K</kbd> buscar
            </span>
            <span>
              <kbd className="rounded bg-surface-2 px-1 font-sans ring-1 ring-border/60">Ctrl B</kbd> menu lateral
            </span>
          </div>

          <div className="border-t border-border/60 p-1.5">
            {/* Antes de sair, apaga as consultas do DevTools guardadas nesta aba (dados do cliente). */}
            <form action={logout} onSubmit={() => clearDevtools()}>
              <button role="menuitem" type="submit" className={cn(item, "text-muted hover:bg-danger/10 hover:text-danger focus-visible:bg-danger/10 focus-visible:text-danger")}>
                <span className="grid size-8 shrink-0 place-items-center">
                  <LogOut className="size-4" aria-hidden />
                </span>
                Sair
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
