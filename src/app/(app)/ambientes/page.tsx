import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton } from "@/components/ui/skeleton";
import { ADMIN_ROLES, getActiveWorkspace } from "@/lib/workspace";
import { listEnvironments } from "@/modules/environments/queries";
import { listAuditEvents } from "@/modules/environments/audit-queries";
import { AuditPanel } from "@/modules/environments/components/audit-panel";
import { EnvironmentsManager } from "@/modules/environments/components/environments-manager";

export const metadata: Metadata = { title: "Ambientes" };

export default function SettingsPage() {
  return (
    <section className="space-y-6">
      <Suspense fallback={<Skeleton className="h-64 rounded-xl" />}>
        <EnvironmentList />
      </Suspense>
      <Suspense fallback={null}>
        <Activity />
      </Suspense>
    </section>
  );
}

async function EnvironmentList() {
  const environments = await listEnvironments();
  return <EnvironmentsManager environments={environments} />;
}

/** Trilha de auditoria: só aparece para owner/admin (RLS) e com a migration 0016 aplicada. */
async function Activity() {
  const workspace = await getActiveWorkspace();
  if (!workspace || !(ADMIN_ROLES as readonly string[]).includes(workspace.role)) return null;
  const [rows, environments] = await Promise.all([listAuditEvents(), listEnvironments()]);
  if (rows === null) return null;
  return <AuditPanel rows={rows} envNames={Object.fromEntries(environments.map((e) => [e.id, e.name]))} />;
}
