import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Activity, ArrowRight, BookOpen, FileSearch } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { hasPortalAccess } from "@/modules/environments/constants";
import { listEnvironments } from "@/modules/environments/queries";
import { latestSnapshots } from "@/modules/monitoring/queries";
import { EnvironmentsHealth } from "@/modules/monitoring/components/environments-health";

export const metadata: Metadata = { title: "Início" };

const ACTIONS = [
  { href: "/analise", icon: FileSearch, title: "Analisar um server.log", text: "Reinícios, erros agrupados, problemas conhecidos e operações lentas." },
  { href: "/monitoramento", icon: Activity, title: "Ver a saúde de um ambiente", text: "Memória, disco, serviços de apoio, licenças e previsão de disco." },
  { href: "/catalogo", icon: BookOpen, title: "Consultar o catálogo", text: "APIs REST, SOAP e SDK com teste, código e IA. Atalho: Ctrl+K." },
];

/**
 * Início: a saúde de todos os ambientes e os três caminhos mais usados pelo suporte. Os avisos
 * ficam no sino do cabeçalho e as execuções no Histórico.
 */
export default function HomePage() {
  return (
    <div className="space-y-8">
      <Suspense fallback={<Skeleton className="h-80 rounded-xl" />}>
        <Health />
      </Suspense>

      <nav aria-label="Atalhos" className="space-y-2">
        <h2 className="text-xs font-medium tracking-wide text-muted uppercase">Atalhos</h2>
        <ul className="grid gap-2 @2xl/main:grid-cols-3">
          {ACTIONS.map(({ href, icon: Icon, title, text }) => (
            <li key={href}>
              <Link
                href={href}
                title={text}
                className="group flex items-center gap-3 rounded-xl px-3 py-2.5 ring-1 ring-border/60 transition hover:bg-surface hover:ring-border"
              >
                <Icon className="size-4 shrink-0 text-accent" aria-hidden />
                <span className="min-w-0 flex-1 truncate text-sm">{title}</span>
                <ArrowRight className="size-3.5 text-muted opacity-0 transition group-hover:translate-x-0.5 group-hover:opacity-100" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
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
