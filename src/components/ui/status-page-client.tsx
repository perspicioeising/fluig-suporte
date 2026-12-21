"use client";

import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft, Check, Copy, RotateCcw } from "lucide-react";
import { secondaryButton } from "./status-page";

/** Endereço que não foi encontrado (lido no navegador). */
export function MissingPath() {
  const pathname = usePathname();
  if (!pathname || pathname === "/") return null;
  return <code className="rounded-md bg-surface-2 px-1.5 py-0.5 font-mono text-[0.9em] break-all text-foreground">{pathname}</code>;
}

/** Volta para a página anterior (ou para o Início, quando não há histórico). */
export function BackButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => (window.history.length > 1 ? router.back() : router.push("/dashboard"))}
      className={secondaryButton}
    >
      <ArrowLeft className="size-4" aria-hidden />
      Voltar
    </button>
  );
}

export function RetryButton({ onRetry }: { onRetry: () => void }) {
  return (
    <button type="button" onClick={onRetry} className={secondaryButton}>
      <RotateCcw className="size-4" aria-hidden />
      Tentar de novo
    </button>
  );
}

/** Código do erro (digest) para o suporte localizar no log do servidor, com cópia. */
export function ErrorDigest({ digest }: { digest: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <p className="mt-4 inline-flex items-center gap-2 rounded-lg bg-surface px-3 py-1.5 text-xs text-muted ring-1 ring-border">
      Código do erro <code className="font-mono text-foreground">{digest}</code>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(digest);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          } catch {
            /* sem área de transferência */
          }
        }}
        aria-label="Copiar o código do erro"
        className="rounded p-1 transition-colors hover:bg-surface-2 hover:text-foreground"
      >
        {copied ? <Check className="size-3.5 text-success" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
      </button>
    </p>
  );
}
