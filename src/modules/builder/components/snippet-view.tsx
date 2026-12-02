"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Snippet } from "../types";

export function SnippetView({ snippets }: { snippets: Snippet[] }) {
  const [activeId, setActiveId] = useState(snippets[0]?.id);
  const [copied, setCopied] = useState(false);

  const active = snippets.find((s) => s.id === activeId) ?? snippets[0];
  if (!active) {
    return <p className="text-sm text-muted">Nenhum exemplo disponível para esta entrada.</p>;
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(active.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard indisponível
    }
  }

  return (
    <section aria-label="Código gerado" className="space-y-2 rounded-xl bg-surface p-5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div role="tablist" aria-label="Linguagem" className="flex flex-wrap w-fit max-w-full gap-1 overflow-x-auto rounded-lg bg-surface-2 p-1">
          {snippets.map((s) => (
            <button
              key={s.id}
              role="tab"
              aria-selected={s.id === active.id}
              onClick={() => setActiveId(s.id)}
              className={cn(
                "px-3 py-1.5 text-sm text-muted hover:text-foreground",
                s.id === active.id && "rounded-md bg-surface text-foreground shadow-sm",
              )}
            >
              {s.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => void copy()}
          className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-surface-2 px-3.5 text-sm font-medium text-foreground transition active:scale-[0.98] hover:bg-border/70 disabled:pointer-events-none disabled:opacity-50"
        >
          {copied ? <Check className="size-4 text-success" aria-hidden /> : <Copy className="size-4" aria-hidden />}
          {copied ? "Copiado" : "Copiar"}
        </button>
      </div>

      {active.notes && active.notes.length > 0 && (
        <ul className="space-y-1 rounded-lg bg-surface-2 p-3 text-xs text-muted">
          {active.notes.map((note, i) => (
            <li key={i}>• {note}</li>
          ))}
        </ul>
      )}

      <pre className="max-h-[32rem] overflow-auto rounded-lg bg-surface-2 p-3 font-mono text-xs whitespace-pre">
        <code>{active.code}</code>
      </pre>
    </section>
  );
}
