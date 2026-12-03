import { Suspense } from "react";
import type { Metadata } from "next";
import { CatalogView } from "@/modules/catalog/components/catalog-view";
import { LoadingState } from "@/components/ui/loading-state";

export const metadata: Metadata = { title: "APIs Fluig" };

export default function CatalogPage({ searchParams }: PageProps<"/catalogo">) {
  return (
    <section className="space-y-4">

      <Suspense
        fallback={
          <LoadingState label="Carregando catálogo..." />
        }
      >
        <CatalogView searchParams={searchParams} />
      </Suspense>
    </section>
  );
}
