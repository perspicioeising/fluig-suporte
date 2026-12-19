"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { ORIGINS, ORIGIN_LABEL, REASONS, REASON_LABEL, SURFACES, SURFACE_LABEL, type ReviewFilters } from "../schemas";
import { reviewHref } from "../review-href";

const select = (on: boolean) =>
  cn("h-9 rounded-lg bg-surface-2 px-2.5 text-sm text-foreground outline-none ring-1 transition focus:ring-accent", on ? "ring-accent/50" : "ring-transparent");

/**
 * Barra de filtros da fila: busca (na pergunta, na resposta e no comentário, com espera de 250 ms)
 * e seletores de tela, nota e motivo. O estado fica na URL.
 */
export function ReviewToolbar({ filters }: { filters: ReviewFilters }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [text, setText] = useState(filters.q ?? "");

  const go = (patch: Parameters<typeof reviewHref>[1]) => start(() => router.replace(reviewHref(filters, patch), { scroll: false }));

  useEffect(() => {
    if (text.trim() === (filters.q ?? "")) return;
    const t = setTimeout(() => start(() => router.replace(reviewHref(filters, { q: text.trim() || undefined }), { scroll: false })), 250);
    return () => clearTimeout(t);
  }, [text, filters, router]);

  const any = !!(filters.tela || filters.nota || filters.motivo || filters.q || filters.origem);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="relative min-w-56 flex-1">
        <span className="sr-only">Buscar nas avaliações</span>
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <input
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, 120))}
          placeholder="Buscar na pergunta, resposta ou comentário"
          className="h-9 w-full rounded-lg bg-surface-2 pr-9 pl-9 text-sm outline-none ring-1 ring-transparent transition placeholder:text-muted focus:ring-accent"
        />
        {pending && <LoaderCircle className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted" aria-label="Filtrando" />}
      </label>
      <select aria-label="Tela" value={filters.tela ?? ""} onChange={(e) => go({ tela: e.target.value || undefined })} className={select(!!filters.tela)}>
        <option value="">Todas as telas</option>
        {SURFACES.map((s) => (
          <option key={s} value={s}>{SURFACE_LABEL[s]}</option>
        ))}
      </select>
      <select aria-label="Nota" value={filters.nota ?? ""} onChange={(e) => go({ nota: e.target.value || undefined })} className={select(!!filters.nota)}>
        <option value="">Boas e ruins</option>
        <option value="ruim">Só ruins 👎</option>
        <option value="boa">Só boas 👍</option>
      </select>
      <select aria-label="Motivo" value={filters.motivo ?? ""} onChange={(e) => go({ motivo: e.target.value || undefined, nota: e.target.value ? "ruim" : filters.nota })} className={select(!!filters.motivo)}>
        <option value="">Qualquer motivo</option>
        {REASONS.map((r) => (
          <option key={r} value={r}>{REASON_LABEL[r]}</option>
        ))}
      </select>
      <select aria-label="Origem" value={filters.origem ?? ""} onChange={(e) => go({ origem: e.target.value || undefined })} className={select(!!filters.origem)}>
        <option value="">Usuários e automáticas</option>
        {ORIGINS.map((o) => (
          <option key={o} value={o}>{ORIGIN_LABEL[o]}</option>
        ))}
      </select>
      {any && (
        <button
          type="button"
          onClick={() => {
            setText("");
            go({ tela: undefined, nota: undefined, motivo: undefined, q: undefined, origem: undefined });
          }}
          className="inline-flex h-9 items-center gap-1 rounded-lg px-2.5 text-sm text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
        >
          <X className="size-3.5" aria-hidden />
          Limpar filtros
        </button>
      )}
    </div>
  );
}
