import type { Metadata } from "next";
import { SupportTabs } from "@/modules/support/components/support-tabs";

export const metadata: Metadata = { title: "Análise de Logs e Configurações" };

export default function AnalysisPage() {
  return (
    <section className="space-y-6">
      <SupportTabs />
    </section>
  );
}
