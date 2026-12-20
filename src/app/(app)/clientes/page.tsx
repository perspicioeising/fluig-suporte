import { Suspense } from "react";
import * as z from "zod";
import type { Metadata } from "next";
import { LoadingState } from "@/components/ui/loading-state";
import { createClient } from "@/lib/supabase/server";
import { getActiveWorkspace } from "@/lib/workspace";
import { listMembers, listWorkspaces } from "@/modules/workspaces/queries";
import { listInvites } from "@/modules/workspaces/invites";
import { staffDirectory, staffPeopleCount, staffWorkspaceEnvironments } from "@/modules/workspaces/staff-queries";
import { WorkspacesManager } from "@/modules/workspaces/components/workspaces-manager";
import { StaffPeople } from "@/modules/workspaces/components/staff-directory";
import { StaffViewTabs } from "@/modules/workspaces/components/staff-view-tabs";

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
        <StaffViewTabs view="pessoas" workspaces={workspaces.length} people={directory?.users.length ?? null} />
        {directory && <StaffPeople directory={directory} />}
      </div>
    );
  }

  // Sem escolha: o workspace ativo, senão o primeiro de que o usuário participa (a equipe vê todos, mas os dela vêm antes).
  const fallback = workspaces.find((w) => w.id === active?.workspaceId) ?? workspaces.find((w) => w.myRole !== null) ?? workspaces[0];
  const selectedId = workspaces.some((w) => w.id === ws) ? (ws as string) : (fallback?.id ?? null);
  const selected = workspaces.find((w) => w.id === selectedId);
  // Links de convite só para quem gerencia o workspace (a tabela é lida com service role).
  const [members, invites, staffEnvironments, people] = await Promise.all([
    selectedId ? listMembers(selectedId) : Promise.resolve([]),
    selected?.canManage ? listInvites(selected.id) : Promise.resolve(null),
    staff && selectedId ? staffWorkspaceEnvironments(selectedId) : Promise.resolve(null),
    staff ? staffPeopleCount() : Promise.resolve(null),
  ]);
  return (
    <div className="space-y-4">
      {staff && <StaffViewTabs view="workspaces" workspaces={workspaces.length} people={people} />}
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
