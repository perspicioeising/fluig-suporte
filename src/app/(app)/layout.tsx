import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { LoadingState } from "@/components/ui/loading-state";
import { AppHeader } from "@/modules/navigation/components/app-header";
import { Sidebar } from "@/modules/navigation/components/sidebar";
import { hasPortalAccess } from "@/modules/environments/constants";
import { EnvironmentProvider } from "@/modules/environments/components/environment-context";
import { listEnvironments } from "@/modules/environments/queries";
import { readSelection, toOptions } from "@/modules/environments/selection";
import { latestSnapshots } from "@/modules/monitoring/queries";
import { getPlatformRole } from "@/lib/platform";
import { getActiveWorkspace, listMyWorkspaces } from "@/lib/workspace";
import { NoWorkspaceNotice } from "@/modules/workspaces/components/no-workspace-notice";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-dvh flex-1">
      <a
        href="#conteudo"
        className="sr-only z-[60] rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Pular para o conteúdo
      </a>

      {/* usePathname() em rotas dinâmicas exige Suspense (Cache Components).
          O fallback tem a mesma largura, cor e borda da sidebar: o conteúdo não "pula" e a cor não pisca. */}
      <Suspense
        fallback={
          <div
            aria-hidden
            className="hidden h-dvh shrink-0 border-r border-chrome-border bg-chrome lg:sticky lg:top-0 lg:block lg:w-60 lg:sidebar-collapsed:w-16"
          />
        }
      >
        <Sidebar />
      </Suspense>

      {/* O conteúdo ocupa o espaço que sobra e acompanha a largura da sidebar. */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* A leitura da sessão usa cookies(): fica atrás de Suspense (Cache Components). */}
        <Suspense
          fallback={
            <>
              <div aria-hidden className="h-16 shrink-0" />
              <div className="@container/main flex-1 px-4 py-5 md:px-6 md:py-6">
                <LoadingState />
              </div>
            </>
          }
        >
          <AuthenticatedContent>{children}</AuthenticatedContent>
        </Suspense>
      </div>
    </div>
  );
}

async function AuthenticatedContent({ children }: { children: React.ReactNode }) {
  await connection();
  // Verificação real de sessão no servidor (o proxy faz apenas checagem otimista).
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  // Ambiente global (seletor do cabeçalho): lista, situação da última coleta e a escolha salva.
  const [environments, selection, platformRole, mine, active] = await Promise.all([
    listEnvironments().catch(() => []),
    readSelection(),
    getPlatformRole(),
    listMyWorkspaces(),
    getActiveWorkspace(),
  ]);
  // Workspaces para o seletor do menu da conta (os arquivados ficam de fora).
  const workspaces = (mine?.workspaces ?? []).filter((w) => !w.archived).map((w) => ({ id: w.workspaceId, name: w.name, kind: w.kind }));
  const overview = await latestSnapshots(environments.filter(hasPortalAccess).map((e) => e.id));
  const manageable = new Set((mine?.workspaces ?? []).filter((w) => !w.archived && (w.role === "owner" || w.role === "admin")).map((w) => w.workspaceId));
  const options = toOptions(environments, new Map(overview.map((o) => [o.environmentId, o.status])), manageable);

  return (
    <EnvironmentProvider options={options} selectedId={selection.selectedId} recent={selection.recent}>
      <AppHeader
        email={user.email ?? ""}
        fullName={typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name : null}
        staff={platformRole !== null}
        workspaces={workspaces}
        activeWorkspaceId={active?.workspaceId ?? null}
      />
      {/* @container/main: as páginas usam container queries (@2xl/main:, @5xl/main: ...), então o layout
          responde à largura real disponível — que muda ao recolher/expandir a sidebar — e não à da tela. */}
      <main id="conteudo" tabIndex={-1} className="@container/main flex-1 px-4 py-5 outline-none md:px-6 md:py-6">
        <div className="mx-auto w-full max-w-[1600px]">
          {(mine?.workspaces.length ?? 0) === 0 && platformRole === null && <NoWorkspaceNotice />}
          {children}
        </div>
      </main>
    </EnvironmentProvider>
  );
}
