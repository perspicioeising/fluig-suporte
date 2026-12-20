import { Suspense } from "react";
import type { Metadata } from "next";
import { getTesterData } from "@/modules/tester/queries";
import { parseTesterPrefill } from "@/modules/builder/tester-link";
import { TesterWorkspace } from "@/modules/tester/components/tester-workspace";
import { CatalogSectionTabs } from "@/modules/catalog/components/catalog-section-tabs";
import { LoadingState } from "@/components/ui/loading-state";

export const metadata: Metadata = { title: "Chamada livre" };

type RawSearchParams = Record<string, string | string[] | undefined>;

/**
 * Chamada livre do catálogo (antigo API Tester): qualquer caminho REST do Fluig, coleções de
 * requisições salvas e o histórico recente. /tester redireciona para cá com a mesma query string.
 */
export default function FreeCallPage({ searchParams }: PageProps<"/catalogo/chamada">) {
  return (
    <section className="space-y-4">
      <Suspense fallback={<LoadingState label="Carregando..." />}>
        <FreeCallContent searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function FreeCallContent({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const [data, raw] = await Promise.all([getTesterData(), searchParams]);
  // Pré-preenchimento vindo do Histórico ou de um link (validado: a URL é entrada não confiável).
  const prefill = parseTesterPrefill(raw);
  return (
    <>
      <CatalogSectionTabs />
      <TesterWorkspace
        // Novo pré-preenchimento = nova instância (estado inicial recalculado).
        key={prefill ? JSON.stringify(prefill) : "manual"}
        environments={data.environments}
        collections={data.collections}
        history={data.history}
        prefill={prefill}
      />
    </>
  );
}
