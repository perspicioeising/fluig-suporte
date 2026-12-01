import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Activity, ArrowRight, BellRing, BookOpen, CircleCheck, FileSearch, Info, OctagonAlert, Search, TriangleAlert } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { listEnvironments } from "@/modules/environments/queries";
import { latestSnapshots } from "@/modules/monitoring/queries";
import { listNotifications } from "@/modules/notifications/actions";

export const metadata: Metadata = { title: "Início" };

const ACTIONS = [
  { href: "/analise", icon: FileSearch, title: "Analisar um server.log", text: "Reinícios, erros agrupados, problemas conhecidos e operações lentas." },
  { href: "/monitoramento", icon: Activity, title: "Ver a saúde de um ambiente", text: "Memória, disco, serviços de apoio, licenças e previsão de disco." },
  { href: "/catalogo", icon: BookOpen, title: "Consultar o catálogo", text: "APIs REST, SOAP e SDK com teste, código e IA." },
];

/**
 * Início: o que precisa de atenção agora (avisos e ambientes), os três caminhos mais usados pelo
 * suporte e a atividade recente. Sem contadores que não ajudam a decidir nada.
 */
export default function HomePage() {
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Início</h1>
          <p className="mt-1 text-sm text-muted">Comece pelo que precisa de atenção ou escolha uma investigação.</p>
        </div>
        <form action="/catalogo" className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <input
            name="q"
            type="search"
            placeholder="Buscar API, serviço ou método…"
            aria-label="Buscar no catálogo"
            className="h-10 w-full rounded-lg bg-surface pr-3 pl-9 text-sm shadow-sm placeholder:text-muted"
          />
        </form>
      </div>

      <div className="grid gap-3 @2xl/main:grid-cols-3">
        {ACTIONS.map(({ href, icon: Icon, title, text }) => (
          <Link
            key={href}
            href={href}
            className="group flex flex-col gap-3 rounded-xl bg-surface p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
          >
            <span className="grid size-10 place-items-center rounded-lg bg-accent/10 text-accent">
              <Icon className="size-5" aria-hidden />
            </span>
            <span>
              <span className="flex items-center gap-1.5 font-medium">
                {title}
                <ArrowRight className="size-4 text-accent opacity-0 transition group-hover:opacity-100" aria-hidden />
              </span>
              <span className="mt-1 block text-sm text-muted">{text}</span>
            </span>
          </Link>
        ))}
      </div>

      <div className="grid gap-4 @4xl/main:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Suspense fallback={<Skeleton className="h-64 rounded-xl" />}>
          <Attention />
        </Suspense>
        <Suspense fallback={<Skeleton className="h-64 rounded-xl" />}>
          <RecentActivity />
        </Suspense>
      </div>
    </div>
  );
}

const SEV_ICON = { alta: OctagonAlert, media: TriangleAlert, baixa: Info } as const;
const SEV_TONE = { alta: "text-danger", media: "text-warning", baixa: "text-muted" } as const;
const DOT = { ok: "bg-success", atencao: "bg-warning", critico: "bg-danger" } as const;

const ago = (iso: string) => {
  const min = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (min < 60) return `há ${Math.max(1, min)} min`;
  const h = Math.round(min / 60);
  return h < 24 ? `há ${h} h` : `há ${Math.round(h / 24)} d`;
};

async function Attention() {
  const [notifications, environments] = await Promise.all([listNotifications(), listEnvironments()]);
  const monitored = environments.filter((e) => e.is_active && e.auth_type === "basic" && e.has_credentials);
  const overview = await latestSnapshots(monitored.map((e) => e.id));
  const names = new Map(monitored.map((e) => [e.id, e.name]));
  const rank = { critico: 0, atencao: 1, ok: 2 } as const;
  const envRows = [...overview].sort((a, b) => rank[a.status] - rank[b.status]).slice(0, 6);
  const unread = notifications.items.filter((n) => !n.read).slice(0, 5);

  return (
    <section className="space-y-4 rounded-xl bg-surface p-5 shadow-sm">
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <BellRing className="size-4 text-accent" aria-hidden />
        Precisa de atenção
      </h2>

      {unread.length === 0 ? (
        <p className="flex items-center gap-2 rounded-lg bg-success/10 px-3 py-2.5 text-sm">
          <CircleCheck className="size-4 text-success" aria-hidden />
          Nenhum aviso pendente.
        </p>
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

      <div className="space-y-2">
        <h3 className="text-xs font-medium text-muted">Ambientes monitorados</h3>
        {monitored.length === 0 ? (
          <p className="text-sm text-muted">
            Nenhum ambiente com usuário e senha de administrador.{" "}
            <Link href="/configuracoes" className="text-accent hover:underline">Cadastrar ambiente</Link>
          </p>
        ) : envRows.length === 0 ? (
          <p className="text-sm text-muted">
            Ainda sem coletas guardadas. <Link href="/monitoramento" className="text-accent hover:underline">Abrir o Monitoramento</Link>
          </p>
        ) : (
          <ul className="grid gap-2 @xl/main:grid-cols-2">
            {envRows.map((o) => (
              <li key={o.environmentId}>
                <Link href={`/monitoramento?env=${o.environmentId}`} className="flex items-center gap-2.5 rounded-lg bg-surface-2/60 px-3 py-2 transition-colors hover:bg-surface-2">
                  <span className={cn("size-2.5 shrink-0 rounded-full", DOT[o.status])} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{names.get(o.environmentId) ?? "Ambiente"}</span>
                    <span className="block text-[11px] text-muted">
                      {o.alerts} alerta(s){o.diskPct !== null ? ` · disco ${o.diskPct.toFixed(0)}%` : ""} · {ago(o.collectedAt)}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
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
                  <span className="w-11 shrink-0 font-mono text-[11px] font-semibold text-muted">{h.method as string}</span>
                  <span className={cn("w-8 shrink-0 font-mono text-xs", ok ? "text-success" : "text-danger")}>{status ?? "ERR"}</span>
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
