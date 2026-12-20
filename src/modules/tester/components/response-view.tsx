"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Stethoscope } from "lucide-react";
import { cn } from "@/lib/utils";
import { CopyButton } from "@/components/ui/copy-button";
import type { ExecuteResponse } from "../schemas";

function statusClass(status: number | null) {
  if (status === null) return "bg-danger/15 text-danger";
  if (status >= 200 && status < 300) return "bg-success/15 text-success";
  if (status >= 300 && status < 400) return "bg-accent/15 text-accent";
  return "bg-danger/15 text-danger";
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function prettify(body: string, contentType: string | undefined) {
  const looksJson =
    /json/i.test(contentType ?? "") || /^\s*[{[]/.test(body);
  if (looksJson) {
    try {
      return JSON.stringify(JSON.parse(body), null, 2);
    } catch {
      return body;
    }
  }
  return body;
}

export function ResponseView({
  response,
  showDiagnoseLink = true,
}: {
  response: ExecuteResponse;
  /** Falso quando a tela já tem o próprio botão "Diagnosticar este erro" (ex.: detalhe do catálogo). */
  showDiagnoseLink?: boolean;
}) {
  const [tab, setTab] = useState<"body" | "headers">("body");
  const [raw, setRaw] = useState(false);

  const contentType = response.headers["content-type"];
  const pretty = useMemo(
    () => (raw ? response.body : prettify(response.body, contentType)),
    [raw, response.body, contentType],
  );

  return (
    <section aria-label="Resposta" className="space-y-3 rounded-xl bg-surface p-5 shadow-sm">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span
          className={cn(
            "rounded px-2 py-0.5 font-mono font-medium",
            statusClass(response.status),
          )}
        >
          {response.status === null ? "Sem resposta" : `${response.status} ${response.statusText}`}
        </span>
        <span className="text-muted">{response.durationMs} ms</span>
        <span className="text-muted">{formatBytes(response.sizeBytes)}</span>
        {contentType && <span className="truncate font-mono text-xs text-muted">{contentType}</span>}
      </div>

      {response.error && (
        <p role="alert" className="rounded-md border border-danger/40 bg-danger/10 p-3 text-sm text-danger">
          {response.error}
        </p>
      )}

      {/* O Fluig responde NotFoundException também quando o usuário não tem permissão no documento. */}
      {response.status !== null && response.status >= 400 && /NotFoundException/.test(response.body.slice(0, 500)) && (
        <p className="rounded-md border border-warning-line bg-warning-soft p-3 text-sm">
          <strong>NotFoundException</strong> nem sempre significa que o recurso não existe: o Fluig devolve o mesmo erro
          quando o usuário do ambiente não tem permissão para vê-lo. Confira o ID e as permissões do usuário.
        </p>
      )}

      {showDiagnoseLink && response.historyId && (response.status === null || response.status >= 400 || "fault" in response) && (
        <p className="text-sm">
          <Link
            href={`/diagnostico?history=${response.historyId}`}
            className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-surface-2 px-3.5 text-sm font-medium text-foreground transition active:scale-[0.98] hover:bg-border/70 disabled:pointer-events-none disabled:opacity-50"
          >
            <Stethoscope className="size-4 text-accent" aria-hidden />
            Diagnosticar este erro
          </Link>
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
      <div role="tablist" aria-label="Partes da resposta" className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-lg bg-surface-2 p-1">
        {(["body", "headers"] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cn(
              "px-3 py-1.5 text-sm text-muted hover:text-foreground",
              tab === t && "rounded-md bg-surface text-foreground shadow-sm",
            )}
          >
            {t === "body" ? "Corpo" : `Headers (${Object.keys(response.headers).length})`}
          </button>
        ))}
      </div>
      {/* Copia o que está na aba: o corpo como aparece (formatado ou não) ou os headers, um por linha. */}
      {tab === "body" ? (
        pretty && <CopyButton text={pretty} label="Copiar resposta" />
      ) : (
        <CopyButton text={Object.entries(response.headers).map(([k, v]) => `${k}: ${v}`).join("\n")} label="Copiar headers" />
      )}
      </div>

      {tab === "body" ? (
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-xs text-muted">
            <input type="checkbox" checked={raw} onChange={(e) => setRaw(e.target.checked)} className="accent-[var(--accent)]" />
            Exibir sem formatar
          </label>
          {response.truncated && (
            <p className="text-xs text-accent">Resposta truncada pelo limite de tamanho.</p>
          )}
          <pre className="max-h-[28rem] overflow-auto rounded-lg bg-surface-2 p-3 font-mono text-xs whitespace-pre-wrap break-words">
            <code>{pretty || "(corpo vazio)"}</code>
          </pre>
        </div>
      ) : (
        <div className="max-h-[28rem] overflow-auto">
          <table className="w-full text-left text-xs">
            <tbody className="divide-y divide-border">
              {Object.entries(response.headers).map(([name, value]) => (
                <tr key={name}>
                  <th scope="row" className="py-1.5 pr-4 align-top font-mono font-medium">
                    {name}
                  </th>
                  <td className="py-1.5 font-mono break-all text-muted">{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
