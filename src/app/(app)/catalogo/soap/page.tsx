import { Suspense } from "react";
import type { Metadata } from "next";
import { listEnvironments } from "@/modules/environments/queries";
import { getOperations, listWsdls } from "@/modules/soap/queries";
import { SoapLab } from "@/modules/soap/components/soap-lab";
import { CatalogSectionTabs } from "@/modules/catalog/components/catalog-section-tabs";
import { LoadingState } from "@/components/ui/loading-state";

export const metadata: Metadata = { title: "WSDLs SOAP" };

type RawSearchParams = Record<string, string | string[] | undefined>;

/**
 * WSDLs SOAP do catálogo (antigo Laboratório SOAP): importar qualquer WSDL, preencher os
 * parâmetros em formulário ou editar o envelope. /soap redireciona para cá com a mesma query string.
 */
export default function SoapPage({ searchParams }: PageProps<"/catalogo/soap">) {
  return (
    <section className="space-y-4">
      <Suspense fallback={<LoadingState label="Carregando..." />}>
        <SoapContent searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function SoapContent({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const raw = await searchParams;
  const wsdlParam = Array.isArray(raw.wsdl) ? raw.wsdl[0] : raw.wsdl;
  const [environments, wsdls] = await Promise.all([listEnvironments(), listWsdls()]);
  const selectedId = wsdls.find((w) => w.id === wsdlParam)?.id ?? null;
  const operations = selectedId ? await getOperations(selectedId) : [];
  return (
    <>
      <CatalogSectionTabs />
      <SoapLab key={selectedId ?? "none"} environments={environments} wsdls={wsdls} selectedId={selectedId} operations={operations} />
    </>
  );
}
