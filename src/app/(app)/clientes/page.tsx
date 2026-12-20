import { Suspense } from "react";
import * as z from "zod";
import type { Metadata } from "next";
import { LoadingState } from "@/components/ui/loading-state";
import { createClient } from "@/lib/supabase/server";
import { getActiveWorkspace } from "@/lib/workspace";
import { listMembers, listWorkspaces } from "@/modules/workspaces/queries";
import { listInvites } from "@/modules/workspaces/invites";
import { WorkspacesManager } from "@/modules/workspaces/components/workspaces-manager";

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
  const supabase = await createClient();
  const [{ platformRole, workspaces }, { data: auth }, active] = await Promise.all([listWorkspaces(), supabase.auth.getUser(), getActiveWorkspace()]);
  // Sem escolha: o workspace ativo, senão o primeiro de que o usuário participa (a equipe vê todos, mas os dela vêm antes).
  const fallback = workspaces.find((w) => w.id === active?.workspaceId) ?? workspaces.find((w) => w.myRole !== null) ?? workspaces[0];
  const selectedId = workspaces.some((w) => w.id === ws) ? (ws as string) : (fallback?.id ?? null);
  const selected = workspaces.find((w) => w.id === selectedId);
  // Links de convite só para quem gerencia o workspace (a tabela é lida com service role).
  const [members, invites] = await Promise.all([
    selectedId ? listMembers(selectedId) : Promise.resolve([]),
    selected?.canManage ? listInvites(selected.id) : Promise.resolve(null),
  ]);
  return (
    <WorkspacesManager
      workspaces={workspaces}
      selectedId={selectedId}
      members={members}
      invites={invites}
      platformRole={platformRole}
      currentUserId={auth.user?.id ?? null}
    />
  );
}
