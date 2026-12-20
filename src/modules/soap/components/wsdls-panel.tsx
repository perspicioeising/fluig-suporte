"use client";

import { useState } from "react";
import Link from "next/link";
import { FileCode2, Trash2 } from "lucide-react";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { deleteWsdl } from "../actions";
import type { WsdlSummary } from "../schemas";

function DeleteWsdl({ wsdl }: { wsdl: WsdlSummary }) {
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        aria-label={`Excluir ${wsdl.name}`}
        title="Excluir o WSDL importado"
        className="grid size-8 place-items-center rounded-lg text-muted transition-colors hover:bg-danger/10 hover:text-danger"
      >
        <Trash2 className="size-4" aria-hidden />
      </button>
    );
  }
  return (
    <form action={deleteWsdl} className="flex items-center gap-1.5">
      <input type="hidden" name="id" value={wsdl.id} />
      <button type="button" onClick={() => setConfirming(false)} className="h-8 rounded-lg px-2 text-xs text-muted hover:bg-surface-2">
        Cancelar
      </button>
      <button type="submit" autoFocus className="h-8 rounded-lg bg-danger px-2.5 text-xs font-medium text-white hover:opacity-90">
        Excluir
      </button>
    </form>
  );
}

/**
 * WSDLs importados (Ambientes): a importação acontece na aba Testar dos métodos SOAP do catálogo;
 * aqui fica a lista para conferir e excluir. Excluir só remove o WSDL do Hubble (o teste volta a
 * pedir a importação), nada muda no Fluig.
 */
export function WsdlsPanel({ wsdls }: { wsdls: WsdlSummary[] }) {
  return (
    <CollapsiblePanel
      title="WSDLs importados"
      icon={FileCode2}
      aside={<span className="text-xs text-muted tabular-nums">{wsdls.length} {wsdls.length === 1 ? "WSDL" : "WSDLs"}</span>}
    >
      <p className="text-xs text-muted">
        Usados pela aba Testar dos métodos SOAP do{" "}
        <Link href="/catalogo?kind=soap" className="text-accent hover:underline">
          catálogo
        </Link>
        , que importa o WSDL do serviço quando falta. Excluir não altera nada no Fluig.
      </p>
      {wsdls.length === 0 ? (
        <p className="rounded-lg bg-surface-2/50 px-3 py-6 text-center text-sm text-muted">Nenhum WSDL importado ainda.</p>
      ) : (
        <ul className="space-y-1.5">
          {wsdls.map((w) => (
            <li key={w.id} className="flex items-center gap-3 rounded-xl px-3 py-2 ring-1 ring-border/50">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent/12 text-accent" aria-hidden>
                <FileCode2 className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{w.name}</span>
                <span className="block truncate font-mono text-[11px] text-muted" title={w.target_namespace ?? undefined}>
                  {w.target_namespace ?? "sem namespace"}
                </span>
              </span>
              <span className="hidden shrink-0 text-xs text-muted tabular-nums @2xl/main:inline">
                {w.operation_count} {w.operation_count === 1 ? "operação" : "operações"}
              </span>
              <span className="hidden w-24 shrink-0 text-right text-xs text-muted tabular-nums @3xl/main:inline">
                {new Date(w.created_at).toLocaleDateString("pt-BR")}
              </span>
              <DeleteWsdl wsdl={w} />
            </li>
          ))}
        </ul>
      )}
    </CollapsiblePanel>
  );
}
