"use client";

import { useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { BookOpen, FileCode2, LoaderCircle, Send } from "lucide-react";
import { Tabs, type TabItem } from "@/components/ui/tabs";

type Section = "/catalogo" | "/catalogo/chamada" | "/catalogo/soap";

/**
 * Seções do catálogo: as APIs da documentação, a chamada livre (qualquer caminho REST, coleções)
 * e os WSDLs SOAP importados (formulário de parâmetros e envelope). Mesmo componente de abas da
 * Análise e do Monitoramento.
 */
export function CatalogSectionTabs() {
  const pathname = usePathname();
  const router = useRouter();
  const [pending, start] = useTransition();
  const value: Section = pathname.startsWith("/catalogo/chamada") ? "/catalogo/chamada" : pathname.startsWith("/catalogo/soap") ? "/catalogo/soap" : "/catalogo";
  const items: TabItem<Section>[] = [
    { id: "/catalogo", label: "APIs da documentação", icon: BookOpen },
    { id: "/catalogo/chamada", label: "Chamada livre", icon: Send },
    { id: "/catalogo/soap", label: "WSDLs SOAP", icon: FileCode2 },
  ];
  return (
    <div className="flex items-center gap-2 border-b border-border/60">
      <Tabs label="Seções do catálogo" items={items} value={value} onChange={(next) => start(() => router.push(next))} className="min-w-0 flex-1" />
      {pending && <LoaderCircle className="size-4 animate-spin text-muted motion-reduce:animate-none" aria-label="Abrindo" />}
    </div>
  );
}
