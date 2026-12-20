import { Suspense } from "react";
import type { Metadata } from "next";
import { Send } from "lucide-react";
import { LoadingState } from "@/components/ui/loading-state";
import { listEnvironments } from "@/modules/environments/queries";
import { parseTesterPrefill } from "@/modules/builder/tester-link";
import { InlineTester } from "@/modules/tester/components/inline-tester";
import { CatalogBackLink } from "@/modules/catalog/components/catalog-back-link";

export const metadata: Metadata = { title: "Chamada livre" };

type RawSearchParams = Record<string, string | string[] | undefined>;

/**
 * Chamada livre do catálogo: qualquer caminho REST do Fluig (inclusive fora da documentação), com
 * o mesmo testador da aba Testar. /tester redireciona para cá; o "Abrir no catálogo" do Histórico
 * chega com a chamada na query string.
 */
export default function FreeCallPage({ searchParams }: PageProps<"/catalogo/chamada">) {
  return (
    <section className="space-y-5">
      <Suspense fallback={<LoadingState label="Carregando..." />}>
        <FreeCallContent searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function FreeCallContent({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const [environments, raw] = await Promise.all([listEnvironments(), searchParams]);
  // Pré-preenchimento vindo do Histórico ou de um link (validado: a URL é entrada não confiável).
  const prefill = parseTesterPrefill(raw);
  return (
    <article className="space-y-5">
      <CatalogBackLink />
      <header className="space-y-2 rounded-xl bg-surface p-5 shadow-sm">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-muted uppercase">
          <Send className="size-3.5" aria-hidden /> Catálogo
        </p>
        <h1 className="text-2xl font-semibold tracking-tight">Chamada livre</h1>
        <p className="max-w-3xl text-sm text-muted">
          Para um caminho REST que não está no catálogo, como serviços customizados do cliente ou APIs mais novas. Para uma API da documentação, use a aba
          Testar da própria API, que já traz os parâmetros. Toda chamada fica no Histórico.
        </p>
      </header>
      <InlineTester
        // Novo pré-preenchimento = nova instância (estado inicial recalculado).
        key={prefill ? JSON.stringify(prefill) : "manual"}
        environments={environments}
        prefill={prefill}
      />
    </article>
  );
}
