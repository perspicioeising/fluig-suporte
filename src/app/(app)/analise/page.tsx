import { Suspense } from "react";
import * as z from "zod";
import type { Metadata } from "next";
import { Skeleton } from "@/components/ui/skeleton";
import { createClient } from "@/lib/supabase/server";
import { SupportTabs } from "@/modules/support/components/support-tabs";
import { ANALYSIS_TABS } from "@/modules/support/tabs";
import { InspectorPanel } from "@/modules/inspector/components/inspector-panel";
import { DATASET_ID_RE, INSPECTOR_TABS, inspectorTabOf } from "@/modules/inspector/tabs";

export const metadata: Metadata = { title: "Análises" };

type RawSearchParams = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Entrada da URL é não confiável: valores inválidos são descartados. */
const SearchSchema = z.object({
  aba: z.enum(ANALYSIS_TABS).catch("logs"),
  env: z.uuid().optional().catch(undefined),
  // Links antigos (?ver=dataset, ?ver=raio-x) abrem a visão Datasets.
  ver: z.preprocess((v) => inspectorTabOf(typeof v === "string" ? v : null) ?? v, z.enum(INSPECTOR_TABS)).catch("solicitacao"),
  n: z.string().regex(/^\d{1,10}$/).optional().catch(undefined),
  ds: z.string().regex(DATASET_ID_RE).optional().catch(undefined),
});

export default function AnalysisPage({ searchParams }: PageProps<"/analise">) {
  return (
    <section className="space-y-6">
      <Suspense fallback={<Skeleton className="h-40 rounded-xl" />}>
        <AnalysisContent searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function AnalysisContent({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const raw = await searchParams;
  const p = SearchSchema.parse({ aba: first(raw.aba), env: first(raw.env), ver: first(raw.ver), n: first(raw.n), ds: first(raw.ds) });
  // A análise salva no navegador é por usuário: outra conta no mesmo navegador não a vê.
  const {
    data: { user },
  } = await (await createClient()).auth.getUser();
  return (
    <SupportTabs
      ownerId={user?.id ?? ""}
      initialTab={p.aba}
      devtools={
        <Suspense fallback={<Skeleton className="h-40 rounded-xl" />}>
          <InspectorPanel env={p.env} view={p.ver} request={p.n} dataset={p.ds} />
        </Suspense>
      }
    />
  );
}
