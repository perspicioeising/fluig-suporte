import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton } from "@/components/ui/skeleton";
import { listEnvironments } from "@/modules/environments/queries";
import { EnvironmentsManager } from "@/modules/environments/components/environments-manager";

export const metadata: Metadata = { title: "Configurações" };

export default function SettingsPage() {
  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Ambientes</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          Os ambientes Fluig usados no Catálogo, nos testes, no SOAP e no Monitoramento. As credenciais são cifradas no
          servidor e nunca voltam para o navegador.
        </p>
      </div>
      <Suspense fallback={<Skeleton className="h-64 rounded-xl" />}>
        <EnvironmentList />
      </Suspense>
    </section>
  );
}

async function EnvironmentList() {
  const environments = await listEnvironments();
  return <EnvironmentsManager environments={environments} />;
}
