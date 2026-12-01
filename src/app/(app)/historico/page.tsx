import { Suspense } from "react";
import type { Metadata } from "next";
import { HistoryView } from "@/modules/history/components/history-view";
import { LoadingState } from "@/components/ui/loading-state";

export const metadata: Metadata = { title: "Histórico" };

export default function HistoryPage({ searchParams }: PageProps<"/historico">) {
  return (
    <section className="space-y-6">

      <Suspense
        fallback={
          <LoadingState label="Carregando histórico..." />
        }
      >
        <HistoryView searchParams={searchParams} />
      </Suspense>
    </section>
  );
}
