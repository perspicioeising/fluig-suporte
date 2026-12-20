import { Blocks, Braces, FileCode2, Network, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { KIND_LABELS, type EntryKind } from "../types";

/** Ícone e cor de cada tipo de entrada (cartões, abas e lista do catálogo). */
export const KIND_ICON: Record<EntryKind, { icon: LucideIcon; color: string }> = {
  rest_new: { icon: Braces, color: "var(--chart-1)" },
  rest_old: { icon: Network, color: "var(--chart-2)" },
  soap: { icon: FileCode2, color: "var(--chart-3)" },
  sdk: { icon: Blocks, color: "var(--chart-4)" },
};

export function KindIcon({ kind, size = "md" }: { kind: EntryKind; size?: "sm" | "md" }) {
  const { icon: Icon, color } = KIND_ICON[kind];
  return (
    <span
      className={cn("grid shrink-0 place-items-center rounded-lg", size === "md" ? "size-9" : "size-7")}
      style={{ background: `color-mix(in oklab, ${color} 14%, transparent)`, color }}
      aria-hidden
    >
      <Icon className={size === "md" ? "size-4" : "size-3.5"} />
    </span>
  );
}

export function KindBadge({ kind }: { kind: EntryKind }) {
  return <span className="rounded-md bg-surface-2 px-2 py-0.5 text-xs text-muted">{KIND_LABELS[kind]}</span>;
}

/** Cor por verbo, como nas ferramentas de API: leitura em verde, criação no acento, alteração em âmbar, exclusão em vermelho. */
const METHOD_TONE: Record<string, string> = {
  GET: "bg-success/12 text-success",
  POST: "bg-accent/12 text-accent",
  PUT: "bg-warning-soft text-warning",
  PATCH: "bg-warning-soft text-warning",
  DELETE: "bg-danger/12 text-danger",
};

export function MethodBadge({ method, className }: { method: string | null; className?: string }) {
  if (!method) return null;
  return (
    <span className={cn("rounded-md px-2 py-0.5 font-mono text-xs font-semibold", METHOD_TONE[method] ?? "bg-surface-2 text-muted", className)}>
      {method}
    </span>
  );
}
