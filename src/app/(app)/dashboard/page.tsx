import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Activity, ArrowRight, BellRing, BookOpen, CircleCheck, FileSearch, Info, OctagonAlert, TriangleAlert } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { MethodBadge } from "@/modules/catalog/components/kind-badge";
import { hasPortalAccess } from "@/modules/environments/constants";
import { listEnvironments } from "@/modules/environments/queries";
import { latestSnapshots } from "@/modules/monitoring/queries";
import { EnvironmentsHealth } from "@/modules/monitoring/components/environments-health";
import { listNotifications } from "@/modules/notifications/actions";

export const metadata: Metadata = { title: "Início" };

const ACTIONS = [
  { href: "/analise", icon: FileSearch, title: "Analisar um server.log", text: "Reinícios, erros agrupados, problemas conhecidos e operações lentas." },
  { href: "/monitoramento", icon: Activity, title: "Ver a saúde de um ambiente", text: "Memória, disco, serviços de apoio, licenças e previsão de disco." },
  { href: "/catalogo", icon: BookOpen, title: "Consultar o catálogo", text: "APIs REST, SOAP e SDK com teste, código e IA. Atalho: Ctrl+K." },
];

/**
 * Início: o que precisa de atenção agora (avisos e ambientes), os três caminhos mais usados pelo
 * suporte e a atividade recente. Sem contadores que não ajudam a decidir nada.
 */
export default function HomePage() {
  return (
    <div className="space-y-6">
      {/* O que muda todo dia vem primeiro; os atalhos (fixos) ficam abaixo, compactos. */}
      <div className="grid gap-4 @4xl/main:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Suspense fallback={<Skeleton className="h-64 rounded-xl" />}>
          <Attention />
        </Suspense>
        <Suspense fallback={<Skeleton className="h-64 rounded-xl" />}>
          <RecentActivity />
        </Suspense>
      </div>

      <Suspense fallback={<Skeleton className="h-56 rounded-xl" />}>
        <Health />
      </Suspense>

      <nav aria-label="Atalhos" className="grid gap-3 @2xl/main:grid-cols-3">
        {ACTIONS.map(({ href, icon: Icon, title, text }) => (
          <Link
            key={href}
            href={href}
            className="group flex items-start gap-3 rounded-xl bg-surface p-4 shadow-sm transition hover:-translate-y-0.5 hover:bg-surface-2"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent/10 text-accent">
              <Icon className="size-4.5" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="flex items-center gap-1.5 text-sm font-medium">
                {title}
                <ArrowRight className="size-4 text-accent opacity-0 transition group-hover:opacity-100" aria-hidden />
              </span>
              <span className="mt-0.5 block text-xs text-muted">{text}</span>
            </span>
          </Link>
        ))}
      </nav>
    </div>
  );
}

const SEV_ICON = { alta: OctagonAlert, media: TriangleAlert, baixa: Info } as const;
const SEV_TONE = { alta: "text-danger", media: "text-warning", baixa: "text-muted" } as const;

const ago = (iso: string) => {
  const min = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (min < 60) return `há ${Math.max(1, min)} min`;
  const h = Math.round(min / 60);
  return h < 24 ? `há ${h} h` : `há ${Math.round(h / 24)} d`;
};

async function Attention() {
  const [notifications, environments] = await Promise.all([listNotifications(), listEnvironments()]);
  const monitored = environments.filter((e) => e.is_active && hasPortalAccess(e));
  const overview = await latestSnapshots(monitored.map((e) => e.id));
  const unread = notifications.items.filter((n) => !n.read).slice(0, 5);
  const counts = { critico: 0, atencao: 0, ok: 0 };
  for (const o of overview) counts[o.status] += 1;
  // "Tudo certo" só quando não há aviso novo E nenhum ambiente crítico ou em atenção.
  const allClear = unread.length === 0 && counts.critico === 0 && counts.atencao === 0;

  return (
    <section className="space-y-4 rounded-xl bg-surface p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <BellRing className="size-4 text-accent" aria-hidden />
          Precisa de atenção
        </h2>
      </div>

      {unread.length === 0 ? (
        allClear ? (
          <p className="flex items-center gap-2 rounded-lg bg-success/10 px-3 py-2.5 text-sm">
            <CircleCheck className="size-4 text-success" aria-hidden />
            Tudo certo: nenhum aviso novo e nenhum ambiente com problema.
          </p>
        ) : (
          <p className="text-xs text-muted">Nenhum aviso novo. Veja em Saúde dos ambientes os que pedem atenção.</p>
        )
      ) : (
        <ul className="space-y-1">
          {unread.map((n) => {
            const Icon = SEV_ICON[n.severity];
            return (
              <li key={n.id}>
                <Link
                  href={n.environmentId ? `/monitoramento?env=${n.environmentId}` : "/monitoramento"}
                  className="flex gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-surface-2"
                >
                  <Icon className={cn("mt-0.5 size-4 shrink-0", SEV_TONE[n.severity])} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{n.title}</span>
                    <span className="block truncate text-xs text-muted">
                      {n.environmentName ?? "Ambiente"} · {ago(n.createdAt)}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

    </section>
  );
}

const hostOf = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

/** Saúde de todos os ambientes com acesso ao portal (antes, aba "Todos os ambientes" do Monitoramento). */
async function loadHealth() {
  const environments = (await listEnvironments()).filter((e) => e.is_active && hasPortalAccess(e));
  const overview = await latestSnapshots(environments.map((e) => e.id));
  // Hora de referência para "há N min", tirada fora do render.
  return { environments, overview, now: Date.now() };
}

async function Health() {
  const { environments, overview, now } = await loadHealth();
  return (
    <EnvironmentsHealth
      environments={environments.map((e) => ({ id: e.id, name: e.name, host: hostOf(e.base_url), client: e.workspace_name ?? null }))}
      overview={overview}
      now={now}
    />
  );
}

const when = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

async function RecentActivity() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("request_history")
    .select("id, kind, method, url, status_code, created_at")
    .order("created_at", { ascending: false })
    .limit(6);
  const items = data ?? [];

  return (
    <section className="space-y-3 rounded-xl bg-surface p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Execuções recentes</h2>
        <Link href="/historico" className="text-xs text-accent hover:underline">Ver histórico</Link>
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-muted">
          Nenhuma chamada executada ainda. Abra uma API no <Link href="/catalogo" className="text-accent hover:underline">catálogo</Link> e use a aba Testar.
        </p>
      ) : (
        <ul className="space-y-0.5">
          {items.map((h) => {
            const status = h.status_code as number | null;
            const ok = status !== null && status >= 200 && status < 300;
            let path = String(h.url);
            try {
              path = new URL(String(h.url).split(" :: ")[0]).pathname + (String(h.url).includes(" :: ") ? ` · ${String(h.url).split(" :: ")[1]}` : "");
            } catch {
              /* mantém o texto original */
            }
            return (
              <li key={h.id as string}>
                <Link href={`/historico?item=${h.id}`} className="flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-surface-2">
                  {/* Mesmo badge de método do catálogo (cor por verbo). */}
                  <span className="w-16 shrink-0">
                    <MethodBadge method={h.method as string} className="px-1.5 text-[11px]" />
                  </span>
                  <span
                    className={cn(
                      "w-11 shrink-0 rounded px-1.5 py-0.5 text-center font-mono text-xs",
                      ok ? "bg-success/12 text-success" : "bg-danger/12 text-danger",
                    )}
                  >
                    {status ?? "ERR"}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-mono text-xs">{path}</span>
                  <span className="shrink-0 text-xs text-muted">{when(h.created_at as string)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
