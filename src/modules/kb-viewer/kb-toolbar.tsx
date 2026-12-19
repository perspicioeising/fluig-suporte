"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { SORTS, kbHref, type KbParams, type Sort } from "./kb-params";

/** Barra da lista: busca ao digitar (250 ms) por título ou URL e a ordenação. Estado na URL. */
export function KbToolbar({ params }: { params: KbParams }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [text, setText] = useState(params.q ?? "");

  useEffect(() => {
    if (text.trim() === (params.q ?? "")) return;
    const t = setTimeout(() => start(() => router.replace(kbHref(params, { q: text.trim() || undefined }), { scroll: false })), 250);
    return () => clearTimeout(t);
  }, [text, params, router]);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="relative min-w-56 flex-1">
        <span className="sr-only">Buscar documento</span>
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <input
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, 100))}
          placeholder="Buscar por título ou URL"
          className="h-9 w-full rounded-lg bg-surface-2 pr-9 pl-9 text-sm outline-none ring-1 ring-transparent transition placeholder:text-muted focus:ring-accent"
        />
        {pending && <LoaderCircle className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted" aria-label="Buscando" />}
      </label>
      <select
        aria-label="Ordenar"
        value={params.ordem}
        onChange={(e) => start(() => router.replace(kbHref(params, { ordem: e.target.value as Sort }), { scroll: false }))}
        className={cn("h-9 rounded-lg bg-surface-2 px-2.5 text-sm text-foreground outline-none ring-1 transition focus:ring-accent", params.ordem !== "titulo" ? "ring-accent/50" : "ring-transparent")}
      >
        {(Object.keys(SORTS) as Sort[]).map((s) => (
          <option key={s} value={s}>{SORTS[s]}</option>
        ))}
      </select>
      {params.q && (
        <button
          type="button"
          onClick={() => {
            setText("");
            start(() => router.replace(kbHref(params, { q: undefined }), { scroll: false }));
          }}
          className="inline-flex h-9 items-center gap-1 rounded-lg px-2.5 text-sm text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
        >
          <X className="size-3.5" aria-hidden />
          Limpar busca
        </button>
      )}
    </div>
  );
}
