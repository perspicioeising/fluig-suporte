import { Suspense } from "react";
import type { Metadata } from "next";
import { LoadingState } from "@/components/ui/loading-state";
import { FeedbackReview } from "@/modules/feedback/components/feedback-review";

export const metadata: Metadata = { title: "Avaliações das respostas", robots: { index: false, follow: false } };

export default function FeedbackReviewPage({ searchParams }: PageProps<"/interno/avaliacoes">) {
  return (
    <section className="space-y-4">
      <Suspense fallback={<LoadingState label="Carregando as avaliações..." />}>
        <FeedbackReview searchParams={searchParams} />
      </Suspense>
    </section>
  );
}
