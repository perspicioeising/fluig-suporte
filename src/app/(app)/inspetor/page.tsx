import { Suspense } from "react";
import * as z from "zod";
import type { Metadata } from "next";
import Link from "next/link";
import { Skeleton } from "@/components/ui/skeleton";
import { listEnvironments } from "@/modules/environments/queries";
import { Inspector } from "@/modules/inspector/components/inspector";
import { INSPECTOR_TABS } from "@/modules/inspector/tabs";

export const metadata: Metadata = { title: "Inspetor" };

type RawSearchParams = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Entrada da URL é não confiável: valores inválidos são descartados. */
const SearchSchema = z.object({
  env: z.uuid().optional().catch(undefined),
  aba: z.enum(INSPECTOR_TABS).catch("solicitacao"),
  n: z.string().regex(/^\d{1,10}$/).optional().catch(undefined),
});

export default function InspectorPage({ searchParams }: PageProps<"/inspetor">) {
  return (
    <section className="space-y-6">
      <Suspense fallback={<Skeleton className="h-40 rounded-xl" />}>
        <InspectorContent searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function InspectorContent({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const raw = await searchParams;
  const params = SearchSchema.parse({ env: first(raw.env), aba: first(raw.aba), n: first(raw.n) });
  // As APIs de processo e dataset exigem a sessão do portal com perfil de administrador: só ambientes Basic.
  const environments = (await listEnvironments()).filter((e) => e.is_active && e.has_credentials && e.auth_type === "basic");
  if (environments.length === 0) {
    return (
      <div className="rounded-xl bg-surface p-8 text-center shadow-sm">
        <p className="font-medium">Nenhum ambiente Basic disponível</p>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted">
          O Inspetor usa a sessão do portal do Fluig. Cadastre um ambiente ativo com usuário e senha de administrador.
        </p>
        <Link href="/ambientes" className="mt-4 inline-flex rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:opacity-90">
          Ir para Ambientes
        </Link>
      </div>
    );
  }
  const initialEnvId = environments.some((e) => e.id === params.env) ? (params.env as string) : environments[0].id;
  return (
    <Inspector
      environments={environments.map((e) => ({ id: e.id, name: e.name }))}
      initialEnvId={initialEnvId}
      initialTab={params.aba}
      initialRequest={params.n}
    />
  );
}
