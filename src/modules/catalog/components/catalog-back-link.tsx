"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { LAST_SEARCH_KEY } from "../types";

/** Só aceita voltar para o próprio catálogo (o valor vem do sessionStorage, então é validado). */
function readLastSearch(): string {
  try {
    const href = sessionStorage.getItem(LAST_SEARCH_KEY) ?? "";
    return /^\/catalogo(\?[^#\s]*)?$/.test(href) ? href : "/catalogo";
  } catch {
    return "/catalogo";
  }
}

const subscribe = () => () => {};

/** Endereço do catálogo com a última busca desta aba (no servidor: o catálogo sem filtros). */
export function useCatalogBackHref(): string {
  return useSyncExternalStore(subscribe, readLastSearch, () => "/catalogo");
}

/** Link "Catálogo" do detalhe: volta com os filtros, a página e a quantidade por página de antes. */
export function CatalogBackLink() {
  const href = useCatalogBackHref();
  return (
    <Link href={href} className="inline-flex items-center gap-1 text-sm text-muted transition-colors hover:text-foreground">
      <ArrowLeft className="size-4" aria-hidden />
      Catálogo
    </Link>
  );
}
