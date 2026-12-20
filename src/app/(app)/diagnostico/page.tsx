import { Suspense } from "react";
import * as z from "zod";
import type { Metadata } from "next";
import { listEnvironments } from "@/modules/environments/queries";
import { getDiagnostic, listDiagnostics, listHistoryOptions } from "@/modules/diagnostics/queries";
import { DiagnosticWorkspace } from "@/modules/diagnostics/components/diagnostic-workspace";
import { LoadingState } from "@/components/ui/loading-state";

export const metadata: Metadata = { title: "Diagnóstico" };

type RawSearchParams = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default function DiagnosticPage({ searchParams }: PageProps<"/diagnostico">) {
  return (
    <section className="space-y-6">

      <Suspense
        fallback={
          <LoadingState label="Carregando..." />
        }
      >
        <DiagnosticContent searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function DiagnosticContent({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const raw = await searchParams;
  const diagnosticParam = first(raw.d);
  const historyParam = first(raw.history);
  const historyId = z.uuid().safeParse(historyParam).success ? (historyParam as string) : null;

  const [environments, diagnostics, historyOptions, saved] = await Promise.all([
    listEnvironments(),
    listDiagnostics(),
    listHistoryOptions(historyId),
    diagnosticParam ? getDiagnostic(diagnosticParam) : Promise.resolve(null),
  ]);

  // Vindo de uma chamada do catálogo (Testar, Chamada livre ou WSDLs SOAP): sugere um texto inicial com os fatos da requisição.
  const attachedHistory = historyId ? historyOptions.find((h) => h.id === historyId) : undefined;
  const initialText = attachedHistory
    ? `${attachedHistory.method} ${attachedHistory.url.split(" :: ")[0]} retornou ${attachedHistory.status_code ?? "sem resposta"}${attachedHistory.error ? `: ${attachedHistory.error}` : ""}`
    : "";

  return (
    <DiagnosticWorkspace
      key={saved?.id ?? `new-${historyId ?? ""}`}
      environments={environments.filter((e) => e.is_active).map((e) => ({ id: e.id, name: e.name }))}
      historyOptions={historyOptions}
      diagnostics={diagnostics}
      initialText={initialText}
      initialHistoryId={attachedHistory ? attachedHistory.id : null}
      saved={saved}
    />
  );
}
