import { Suspense } from "react";
import * as z from "zod";
import type { Metadata } from "next";
import { LoadingState } from "@/components/ui/loading-state";
import { createClient } from "@/lib/supabase/server";
import { listMembers, listWorkspaces } from "@/modules/workspaces/queries";
import { WorkspacesManager } from "@/modules/workspaces/components/workspaces-manager";

export const metadata: Metadata = { title: "Membros" };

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
  const [{ platformRole, workspaces }, { data: auth }] = await Promise.all([listWorkspaces(), supabase.auth.getUser()]);
  // Sem escolha: o primeiro cliente de que o usuário participa (a equipe TOTVS vê todos, mas o dela vem antes).
  const fallback = workspaces.find((w) => w.myRole !== null) ?? workspaces[0];
  const selectedId = workspaces.some((w) => w.id === ws) ? (ws as string) : (fallback?.id ?? null);
  const members = selectedId ? await listMembers(selectedId) : [];
  return (
    <WorkspacesManager
      workspaces={workspaces}
      selectedId={selectedId}
      members={members}
      platformRole={platformRole}
      currentUserId={auth.user?.id ?? null}
    />
  );
}
