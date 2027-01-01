"use client";

import { useEffect } from "react";
import { HomeLink, StatusPage } from "@/components/ui/status-page";
import { ErrorDigest, RetryButton } from "@/components/ui/status-page-client";

/** Erro inesperado numa tela da área logada: fica no conteúdo, com sidebar e cabeçalho. */
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const digest = error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : null;
  return (
    <StatusPage
      inShell
      code="Ops!"
      title="Algo saiu do previsto nesta tela"
      showShortcuts={false}
      actions={
        <>
          <RetryButton onRetry={retry} />
          <HomeLink />
        </>
      }
    >
      <p>Pode ter sido uma instabilidade passageira. Tente de novo; se continuar, mande o código abaixo para a equipe do Fluig Hubble.</p>
      {digest && <ErrorDigest digest={digest} />}
    </StatusPage>
  );
}
