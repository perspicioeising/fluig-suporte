import { cn } from "@/lib/utils";
import { KIND_LABELS, type EntryKind } from "../types";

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
