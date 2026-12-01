"use client";

import { useState } from "react";
import { Languages } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Mostra a tradução em português quando existe e é diferente do original, com a marca
 * "Tradução automática" e a opção de ver o texto oficial (em inglês).
 */
export function TranslatedText({
  original,
  translated,
  className,
  as: Tag = "p",
}: {
  original: string;
  translated?: string | null;
  className?: string;
  as?: "p" | "span";
}) {
  const [showOriginal, setShowOriginal] = useState(false);
  const hasTranslation = !!translated && translated.trim() !== original.trim();
  if (!hasTranslation) return <Tag className={className}>{original}</Tag>;

  return (
    <Tag className={className}>
      {showOriginal ? original : translated}
      <button
        type="button"
        onClick={() => setShowOriginal((v) => !v)}
        title={showOriginal ? "Mostrar a tradução" : "Tradução automática do texto oficial. Clique para ver o original."}
        className={cn("ml-1.5 inline-flex items-center gap-1 align-middle text-[11px] text-muted hover:text-accent")}
      >
        <Languages className="size-3" aria-hidden />
        {showOriginal ? "ver tradução" : "tradução automática · ver original"}
      </button>
    </Tag>
  );
}
