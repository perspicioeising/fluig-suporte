import { Suspense } from "react";
import * as z from "zod";
import type { Metadata } from "next";
import { Skeleton } from "@/components/ui/skeleton";
import { listMembers, listWorkspaces } from "@/modules/workspaces/queries";
import { WorkspacesManager } from "@/modules/workspaces/components/workspaces-manager";

export const metadata: Metadata = { title: "Clientes e equipe" };

type RawSearchParams = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default function ClientsPage({ searchParams }: PageProps<"/clientes">) {
  return (
    <section className="space-y-6">
      <Suspense fallback={<Skeleton className="h-64 rounded-xl" />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Content({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const raw = await searchParams;
  const ws = z.uuid().optional().catch(undefined).parse(first(raw.ws));
  const { platformRole, workspaces } = await listWorkspaces();
  // Sem escolha: o primeiro cliente (para quem tem um só, já abre direto).
  const selectedId = workspaces.some((w) => w.id === ws) ? (ws as string) : (workspaces[0]?.id ?? null);
  const members = selectedId ? await listMembers(selectedId) : [];
  return <WorkspacesManager workspaces={workspaces} selectedId={selectedId} members={members} platformRole={platformRole} />;
}
