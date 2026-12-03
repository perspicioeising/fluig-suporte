import { Suspense } from "react";
import type { Metadata } from "next";
import { LoadingState } from "@/components/ui/loading-state";
import { KbViewer } from "@/modules/kb-viewer/kb-viewer";

export const metadata: Metadata = { title: "Base de conhecimento", robots: { index: false, follow: false } };

export default function KbViewerPage({ searchParams }: PageProps<"/interno/base-conhecimento">) {
  return (
    <section className="space-y-4">
      <Suspense fallback={<LoadingState label="Carregando a base..." />}>
        <KbViewer searchParams={searchParams} />
      </Suspense>
    </section>
  );
}
