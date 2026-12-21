import { Suspense } from "react";
import type { Metadata } from "next";
import { HomeLink, StatusPage } from "@/components/ui/status-page";
import { BackButton, MissingPath } from "@/components/ui/status-page-client";

export const metadata: Metadata = { title: "Página não encontrada" };

/** 404 de qualquer endereço que não existe (fora da área logada: tela cheia, com a marca). */
export default function NotFound() {
  return (
    <StatusPage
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
        . Ele pode ter mudado de lugar ou o link está incompleto. Confira o endereço ou siga por um dos atalhos abaixo.
      </p>
    </StatusPage>
  );
}
