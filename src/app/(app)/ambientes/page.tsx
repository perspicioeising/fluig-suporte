import { Suspense } from "react";
import * as z from "zod";
import type { Metadata } from "next";
import { Skeleton } from "@/components/ui/skeleton";
import { ADMIN_ROLES, getActiveWorkspace } from "@/lib/workspace";
import { listEnvironments } from "@/modules/environments/queries";
import { listAuditEvents } from "@/modules/environments/audit-queries";
import { listWorkspaces } from "@/modules/workspaces/queries";
import { AuditPanel } from "@/modules/environments/components/audit-panel";
import { EnvironmentsManager } from "@/modules/environments/components/environments-manager";
import { hasPortalAccess } from "@/modules/environments/constants";
import { listWidgetTokens } from "@/modules/widget-api/queries";
import { WidgetTokensPanel } from "@/modules/widget-api/components/widget-tokens-panel";

export const metadata: Metadata = { title: "Ambientes" };

type RawSearchParams = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
/** Entrada da URL é não confiável: ?editar= só vale como uuid (abre a edição desse ambiente). */
const SearchSchema = z.object({ editar: z.uuid().optional().catch(undefined) });

export default function SettingsPage({ searchParams }: PageProps<"/ambientes">) {
  return (
    <section className="space-y-6">
      <Suspense fallback={<Skeleton className="h-64 rounded-xl" />}>
        <EnvironmentList searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={null}>
        <WidgetTokens />
      </Suspense>
      <Suspense fallback={null}>
        <Activity />
      </Suspense>
    </section>
  );
}

async function EnvironmentList({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const { editar } = SearchSchema.parse({ editar: first((await searchParams).editar) });
  const [environments, { workspaces }] = await Promise.all([listEnvironments(), listWorkspaces()]);
  const adminWorkspaces = workspaces.filter((w) => !w.archived && (w.myRole === "owner" || w.myRole === "admin")).map((w) => ({ id: w.id, name: w.name }));
  return <EnvironmentsManager environments={environments} adminWorkspaces={adminWorkspaces} initialEditId={editar} />;
}

/** Trilha de auditoria: só aparece para owner/admin (RLS) e com a migration 0016 aplicada. */
async function Activity() {
  const workspace = await getActiveWorkspace();
  if (!workspace || !(ADMIN_ROLES as readonly string[]).includes(workspace.role)) return null;
  const [rows, environments] = await Promise.all([listAuditEvents(), listEnvironments()]);
  if (rows === null) return null;
  return <AuditPanel rows={rows} envNames={Object.fromEntries(environments.map((e) => [e.id, e.name]))} />;
}

/** Integração com o Fluig (widget): só owner/admin e com a migration 0019 aplicada. */
async function WidgetTokens() {
  const workspace = await getActiveWorkspace();
  if (!workspace || !(ADMIN_ROLES as readonly string[]).includes(workspace.role)) return null;
  const [tokens, environments] = await Promise.all([listWidgetTokens(), listEnvironments()]);
  if (tokens === null) return null;
  return (
    <WidgetTokensPanel
      tokens={tokens}
      environments={environments.filter((e) => e.is_active).map((e) => ({ id: e.id, name: e.name, portal: hasPortalAccess(e) }))}
    />
  );
}
