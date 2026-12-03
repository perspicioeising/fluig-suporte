"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck, Info, OctagonAlert, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { listNotifications, markAllNotificationsRead, type NotificationsState } from "../actions";

const POLL_MS = 60_000;

const ICON = { alta: OctagonAlert, media: TriangleAlert, baixa: Info } as const;
const TONE = { alta: "text-danger", media: "text-warning", baixa: "text-muted" } as const;

function timeAgo(iso: string): string {
  const diff = Math.max(0, Date.now() - Date.parse(iso));
  const min = Math.round(diff / 60_000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

/**
 * Sino de notificações do Monitoramento (cabeçalho). Atualiza a cada minuto com a aba visível.
 * Abre um painel lateral leve (sem modal). Some se a migration de notificações não foi aplicada.
 */
export function NotificationsBell() {
  const [state, setState] = useState<NotificationsState | null>(null);
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    try {
      setState(await listNotifications());
    } catch {
      /* falha de rede: mantém o último estado */
    }
  }, []);

  // Busca ao montar e a cada minuto (setState só no retorno da promessa).
  useEffect(() => {
    let active = true;
    const load = () =>
      listNotifications()
        .then((next) => {
          if (active) setState(next);
        })
        .catch(() => undefined);
    load();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, POLL_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  // Fecha ao clicar fora ou com Esc.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!state?.available) return null;

  async function readAll() {
    await markAllNotificationsRead();
    await refresh();
  }

  return (
    <div ref={panelRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={state.unread > 0 ? `Notificações: ${state.unread} não lida(s)` : "Notificações"}
        className="relative grid size-9 place-items-center rounded-full text-muted transition-colors hover:bg-surface-2 hover:text-foreground focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
      >
        <Bell className="size-[18px]" aria-hidden />
        {state.unread > 0 && (
          <span className="absolute top-0.5 right-0.5 grid min-w-4 ring-2 ring-background place-items-center rounded-full bg-danger px-1 text-[10px] font-semibold text-white tabular-nums">
            {state.unread > 9 ? "9+" : state.unread}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notificações"
          className="absolute right-0 z-50 mt-2 w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-xl bg-surface text-foreground shadow-xl ring-1 ring-black/5 animate-fade-in"
        >
          <div className="flex items-center justify-between px-4 pt-3 pb-2">
            <p className="text-sm font-semibold">Notificações</p>
            {state.unread > 0 && (
              <button type="button" onClick={() => void readAll()} className="inline-flex items-center gap-1 text-xs text-accent hover:underline">
                <CheckCheck className="size-3.5" aria-hidden />
                Marcar todas como lidas
              </button>
            )}
          </div>
          {state.items.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-muted">
              Nenhum aviso. Os alertas do Monitoramento (disco, serviços, healthCheck) aparecem aqui.
            </div>
          ) : (
            <ul className="max-h-[60vh] space-y-0.5 overflow-y-auto p-1.5">
              {state.items.map((n) => {
                const Icon = ICON[n.severity];
                return (
                  <li key={n.id} className={cn("flex gap-3 rounded-lg px-2.5 py-2.5", !n.read && "bg-accent/5")}>
                    <Icon className={cn("mt-0.5 size-4 shrink-0", TONE[n.severity])} aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{n.title}</p>
                      <p className="mt-0.5 text-xs text-muted">{n.detail}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-muted">
                        {n.environmentName && n.environmentId && (
                          <Link href={`/monitoramento?env=${n.environmentId}`} onClick={() => setOpen(false)} className="text-accent hover:underline">
                            {n.environmentName}
                          </Link>
                        )}
                        <span>{timeAgo(n.createdAt)}</span>
                      </p>
                    </div>
                    {!n.read && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-accent" aria-label="Não lida" />}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
