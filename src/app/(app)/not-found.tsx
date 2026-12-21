import { Suspense } from "react";
import { HomeLink, StatusPage } from "@/components/ui/status-page";
import { BackButton, MissingPath } from "@/components/ui/status-page-client";

/** notFound() dentro da área logada: a página aparece no conteúdo, com sidebar e cabeçalho. */
export default function AppNotFound() {
  return (
    <StatusPage
      inShell
      code="404"
      title="Esta página saiu da órbita"
      actions={
        <>
          <HomeLink />
          <BackButton />
        </>
      }
    >
      <p>
        Não encontramos{" "}
        <Suspense fallback="este endereço">
          <MissingPath />
        </Suspense>
        , ou ele não está disponível para a sua conta. Confira o endereço ou siga por um dos atalhos abaixo.
      </p>
    </StatusPage>
  );
}
