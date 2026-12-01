import "server-only";
import Link from "next/link";
import { listEnvironments } from "@/modules/environments/queries";
import { Inspector } from "./inspector";
import type { InspectorTab } from "../tabs";

/**
 * Aba DevTools da tela de Análises: carrega os ambientes Basic (as APIs de processo e dataset
 * exigem a sessão do portal) e entrega ao Inspetor.
 */
export async function InspectorPanel({ env, view, request }: { env?: string; view: InspectorTab; request?: string }) {
  const environments = (await listEnvironments()).filter((e) => e.is_active && e.has_credentials && e.auth_type === "basic");
  if (environments.length === 0) {
    return (
      <div className="rounded-xl bg-surface p-8 text-center shadow-sm">
        <p className="font-medium">Nenhum ambiente Basic disponível</p>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted">
          O DevTools usa a sessão do portal do Fluig. Cadastre um ambiente ativo com usuário e senha de administrador.
        </p>
        <Link href="/ambientes" className="mt-4 inline-flex rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:opacity-90">
          Ir para Ambientes
        </Link>
      </div>
    );
  }
  const initialEnvId = environments.some((e) => e.id === env) ? (env as string) : environments[0].id;
  return (
    <Inspector
      environments={environments.map((e) => ({ id: e.id, name: e.name }))}
      initialEnvId={initialEnvId}
      initialTab={view}
      initialRequest={request}
    />
  );
}
