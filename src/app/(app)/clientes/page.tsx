import { Suspense } from "react";
import Link from "next/link";
import * as z from "zod";
import type { Metadata } from "next";
import { Building2, Users } from "lucide-react";
import { LoadingState } from "@/components/ui/loading-state";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/server";
import { getActiveWorkspace } from "@/lib/workspace";
import { listMembers, listWorkspaces } from "@/modules/workspaces/queries";
import { listInvites } from "@/modules/workspaces/invites";
import { staffDirectory, staffWorkspaceEnvironments } from "@/modules/workspaces/staff-queries";
import { WorkspacesManager } from "@/modules/workspaces/components/workspaces-manager";
import { StaffPeople } from "@/modules/workspaces/components/staff-directory";

export const metadata: Metadata = { title: "Workspaces" };

type RawSearchParams = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default function ClientsPage({ searchParams }: PageProps<"/clientes">) {
  return (
    <section className="space-y-6">
      <Suspense fallback={<LoadingState />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

/** Visões da equipe da plataforma: workspaces (com edição e ambientes) ou pessoas (todas as contas). */
function StaffTabs({ view }: { view: "workspaces" | "pessoas" }) {
  const tab = (value: "workspaces" | "pessoas", href: "/clientes" | "/clientes?visao=pessoas", label: string, Icon: typeof Users) => (
    <Link
      href={href}
      scroll={false}
      aria-current={view === value ? "page" : undefined}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
        view === value ? "bg-surface shadow-sm" : "text-muted hover:text-foreground",
      )}
    >
      <Icon className="size-4" aria-hidden />
      {label}
    </Link>
  );
  return (
    <nav aria-label="Visão" className="inline-flex gap-1 rounded-xl bg-surface-2/60 p-1">
      {tab("workspaces", "/clientes", "Workspaces", Building2)}
      {tab("pessoas", "/clientes?visao=pessoas", "Pessoas", Users)}
    </nav>
  );
}

async function Content({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const raw = await searchParams;
  const ws = z.uuid().optional().catch(undefined).parse(first(raw.ws));
  const view = z.enum(["workspaces", "pessoas"]).catch("workspaces").parse(first(raw.visao) ?? "workspaces");
  const supabase = await createClient();
  const [{ platformRole, workspaces }, { data: auth }, active] = await Promise.all([listWorkspaces(), supabase.auth.getUser(), getActiveWorkspace()]);
  const staff = platformRole !== null;

  if (staff && view === "pessoas") {
    const directory = await staffDirectory();
    return (
      <div className="space-y-4">
        <StaffTabs view="pessoas" />
        {directory && <StaffPeople directory={directory} />}
      </div>
    );
  }

  // Sem escolha: o workspace ativo, senão o primeiro de que o usuário participa (a equipe vê todos, mas os dela vêm antes).
  const fallback = workspaces.find((w) => w.id === active?.workspaceId) ?? workspaces.find((w) => w.myRole !== null) ?? workspaces[0];
  const selectedId = workspaces.some((w) => w.id === ws) ? (ws as string) : (fallback?.id ?? null);
  const selected = workspaces.find((w) => w.id === selectedId);
  // Links de convite só para quem gerencia o workspace (a tabela é lida com service role).
  const [members, invites, staffEnvironments] = await Promise.all([
    selectedId ? listMembers(selectedId) : Promise.resolve([]),
    selected?.canManage ? listInvites(selected.id) : Promise.resolve(null),
    staff && selectedId ? staffWorkspaceEnvironments(selectedId) : Promise.resolve(null),
  ]);
  return (
    <div className="space-y-4">
      {staff && <StaffTabs view="workspaces" />}
      <WorkspacesManager
        workspaces={workspaces}
        selectedId={selectedId}
        members={members}
        invites={invites}
        platformRole={platformRole}
        currentUserId={auth.user?.id ?? null}
        staffEnvironments={staffEnvironments}
      />
    </div>
  );
}
