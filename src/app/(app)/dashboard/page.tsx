import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Activity as ActivityIcon, BellRing, BookOpen, Bot, CircleAlert, FileSearch, Server, Sparkles, Zap, type LucideIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/server";
import { countLabel } from "@/lib/plural";
import { ACTIVITY_DAYS, HEALTH_DAYS, loadActivity, loadHealthMap, loadMonitored } from "@/modules/dashboard/queries";
import { DASHBOARD_TZ, greeting } from "@/modules/dashboard/stats";
import { DashPanel, HealthHeatmap, KpiCard, MiniBars, StatusSplit } from "@/modules/dashboard/components/dashboard-parts";
import { EnvironmentsHealth } from "@/modules/monitoring/components/environments-health";
import { listNotifications } from "@/modules/notifications/actions";
import { displayName } from "@/modules/profile/display";

export const metadata: Metadata = { title: "Início" };

const ACTIONS: { href: "/analise" | "/monitoramento" | "/catalogo" | "/assistente"; icon: LucideIcon; label: string }[] = [
  { href: "/analise", icon: FileSearch, label: "Analisar server.log" },
  { href: "/monitoramento", icon: ActivityIcon, label: "Monitoramento" },
  { href: "/catalogo", icon: BookOpen, label: "Catálogo de APIs" },
  { href: "/assistente", icon: Sparkles, label: "Assistente IA" },
];

/**
 * Início: quem está logado, atalhos, indicadores com dados reais do workspace (chamadas de API,
 * respostas do assistente e saúde dos ambientes), mapa de saúde da semana e alertas recentes.
 * Cada bloco carrega à parte (Suspense), para o painel aparecer aos poucos e não esperar o mais lento.
 */
export default function HomePage() {
  return (
    <div className="space-y-6">
      <Suspense fallback={<Skeleton className="h-24 rounded-2xl" />}>
        <Greeting />
      </Suspense>

      <Suspense
        fallback={
          <div className="grid gap-4 @2xl/main:grid-cols-2 @6xl/main:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-52 rounded-2xl" />
            ))}
          </div>
        }
      >
        <Kpis />
      </Suspense>

      <div className="grid gap-4 @5xl/main:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Suspense fallback={<Skeleton className="h-80 rounded-2xl" />}>
          <WeekHealth />
        </Suspense>
        <Suspense fallback={<Skeleton className="h-80 rounded-2xl" />}>
          <RecentAlerts />
        </Suspense>
      </div>

      <Suspense fallback={<Skeleton className="h-64 rounded-2xl" />}>
        <CurrentHealth />
      </Suspense>
    </div>
  );
}

/** Hora de referência da requisição, lida fora da renderização (dinâmica: depois de connection()). */
async function requestTime(): Promise<number> {
  await connection();
  return Date.now();
}

async function Greeting() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const now = await requestTime();
  const name = displayName(typeof user?.user_metadata?.full_name === "string" ? user.user_metadata.full_name : null, user?.email ?? "");
  const firstName = name.split(" ")[0];
  const today = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: DASHBOARD_TZ }).format(new Date(now));
  return (
    <header className="relative overflow-hidden rounded-2xl bg-surface px-6 py-5 shadow-sm ring-1 ring-border/50">
      <span aria-hidden className="pointer-events-none absolute inset-0 bg-linear-to-r from-primary/15 via-accent/8 to-transparent" />
      <span aria-hidden className="pointer-events-none absolute -top-24 -right-10 size-64 rounded-full bg-accent/10 blur-3xl" />
      <div className="relative flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted first-letter:uppercase">{today}</p>
          <h2 className="truncate text-2xl font-semibold tracking-tight">
            {greeting(now)}, {firstName}
          </h2>
          <p className="text-sm text-muted">Visão geral dos seus ambientes Fluig e da atividade no Hubble.</p>
        </div>
        <nav aria-label="Atalhos" className="flex flex-wrap gap-2">
          {ACTIONS.map(({ href, icon: Icon, label }) => (
            <Link
              key={href}
              href={href}
              className="inline-flex h-9 items-center gap-2 rounded-full bg-surface/80 px-3.5 text-sm font-medium ring-1 ring-border/70 backdrop-blur transition hover:bg-surface hover:ring-accent/50 active:scale-[0.98]"
            >
              <Icon className="size-4 text-accent" aria-hidden />
              {label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}

async function Kpis() {
  const now = await requestTime();
  const [{ environments, overview }, activity] = await Promise.all([loadMonitored(), loadActivity(now)]);
  const byId = new Map(overview.map((o) => [o.environmentId, o]));
  const counts = { critico: 0, atencao: 0, ok: 0, sem: 0 };
  for (const e of environments) counts[byId.get(e.id)?.status ?? "sem"] += 1;
  const problems = counts.critico + counts.atencao;
  const req = activity.requests;
  const ai = activity.assistant;
  const pct = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
  const errTone = req?.errorRate == null ? "accent" : req.errorRate >= 20 ? "danger" : req.errorRate >= 5 ? "warning" : "success";

  return (
    <div className="grid gap-4 @2xl/main:grid-cols-2 @6xl/main:grid-cols-4">
      <KpiCard
        icon={Server}
        label="Ambientes monitorados"
        value={environments.length.toLocaleString("pt-BR")}
        detail={environments.length === 0 ? "nenhum com acesso ao portal" : problems > 0 ? `${countLabel(problems, "precisa", "precisam")} de atenção` : "todos sem problemas na última coleta"}
        href="/monitoramento"
        tone={counts.critico > 0 ? "danger" : counts.atencao > 0 ? "warning" : "success"}
      >
        <StatusSplit counts={counts} />
      </KpiCard>
      <KpiCard
        icon={Zap}
        label="Chamadas de API"
        value={req ? req.total.toLocaleString("pt-BR") : "—"}
        detail={req ? `últimos ${ACTIVITY_DAYS} dias${req.medianMs !== null ? ` · mediana ${req.medianMs.toLocaleString("pt-BR")} ms` : ""}` : "histórico indisponível"}
        href="/historico"
      >
        {req && <MiniBars points={req.perDay} />}
      </KpiCard>
      <KpiCard
        icon={CircleAlert}
        label="Taxa de erro"
        value={req?.errorRate == null ? "—" : pct(req.errorRate)}
        detail={req && req.total > 0 ? `${countLabel(req.failed, "falha", "falhas")} (HTTP 4xx/5xx ou sem resposta)` : "sem chamadas no período"}
        href="/historico"
        tone={errTone}
      >
        {req && <MiniBars points={req.errorRatePerDay} tone={errTone} format={pct} />}
      </KpiCard>
      <KpiCard
        icon={Bot}
        label="Respostas do assistente"
        value={ai ? ai.total.toLocaleString("pt-BR") : "—"}
        detail={ai ? `últimos ${ACTIVITY_DAYS} dias` : "conversas indisponíveis"}
        href="/assistente"
      >
        {ai && <MiniBars points={ai.perDay} />}
      </KpiCard>
    </div>
  );
}

async function WeekHealth() {
  const map = await loadHealthMap(await requestTime());
  const VISIBLE = 10;
  // Do pior para o melhor (dias críticos e em atenção primeiro): o que precisa de olho fica no topo.
  const score = (cells: (string | null)[]) => cells.reduce((a, c) => a + (c === "critico" ? 100 : c === "atencao" ? 10 : c === "ok" ? 1 : 0), 0);
  const rows = map ? [...map.rows].sort((a, b) => score(b.cells) - score(a.cells) || a.name.localeCompare(b.name, "pt-BR")) : [];
  return (
    <DashPanel title={`Saúde da semana`} subtitle={`Últimos ${HEALTH_DAYS} dias, pelas coletas do Monitoramento`} href="/monitoramento" hrefLabel="Monitoramento">
      {!map ? (
        <p className="py-8 text-center text-sm text-muted">O histórico de coletas ainda não está disponível neste banco.</p>
      ) : rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">
          Nenhum ambiente com acesso ao portal.{" "}
          <Link href="/ambientes" className="text-accent hover:underline">
            Cadastrar ambiente
          </Link>
        </p>
      ) : (
        <>
          <HealthHeatmap days={map.days} rows={rows.slice(0, VISIBLE)} />
          {rows.length > VISIBLE && <p className="text-xs text-muted">E mais {countLabel(rows.length - VISIBLE, "ambiente", "ambientes")} no Monitoramento.</p>}
        </>
      )}
    </DashPanel>
  );
}

const SEVERITY = {
  alta: { dot: "bg-danger", label: "Alta" },
  media: { dot: "bg-warning", label: "Média" },
  baixa: { dot: "bg-accent", label: "Baixa" },
} as const;

function ago(iso: string, now: number): string {
  const min = Math.round((now - Date.parse(iso)) / 60_000);
  if (min < 60) return `há ${Math.max(1, min)} min`;
  const h = Math.round(min / 60);
  return h < 24 ? `há ${h} h` : `há ${Math.round(h / 24)} d`;
}

async function RecentAlerts() {
  const now = await requestTime();
  const state = await listNotifications();
  const items = state.items.slice(0, 6);
  return (
    <DashPanel
      title="Alertas recentes"
      subtitle={state.available ? (state.unread > 0 ? `${countLabel(state.unread, "não lido", "não lidos")} no sino` : "Tudo lido") : undefined}
      href="/monitoramento"
      hrefLabel="Ver ambientes"
    >
      {!state.available || items.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 py-8 text-center">
          <span className="grid size-10 place-items-center rounded-full bg-success/10 text-success">
            <BellRing className="size-5" aria-hidden />
          </span>
          <p className="text-sm font-medium">Nenhum alerta</p>
          <p className="max-w-56 text-xs text-muted">Os avisos da coleta diária do Monitoramento aparecem aqui e no sino.</p>
        </div>
      ) : (
        <ul className="-mx-2 space-y-0.5">
          {items.map((n) => (
            <li key={n.id}>
              <Link
                href={n.environmentId ? `/monitoramento?env=${n.environmentId}` : "/monitoramento"}
                className="flex items-start gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-surface-2"
                title={n.detail}
              >
                <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", SEVERITY[n.severity].dot, n.read && "opacity-40")} aria-label={`Severidade ${SEVERITY[n.severity].label}`} />
                <span className="min-w-0 flex-1">
                  <span className={cn("block truncate text-sm", !n.read && "font-medium")}>{n.title}</span>
                  <span className="block truncate text-xs text-muted">
                    {n.environmentName ?? "Workspace"} · {ago(n.createdAt, now)}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </DashPanel>
  );
}

async function CurrentHealth() {
  const now = await requestTime();
  const { environments, overview } = await loadMonitored();
  return (
    <DashPanel title="Situação atual" subtitle="Última coleta de cada ambiente, do pior para o melhor" href="/monitoramento" hrefLabel="Monitoramento">
      <EnvironmentsHealth environments={environments} overview={overview} now={now} embedded />
    </DashPanel>
  );
}
