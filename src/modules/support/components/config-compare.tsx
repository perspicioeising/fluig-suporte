"use client";

import { useMemo, useState } from "react";
import { ArrowLeftRight, Columns2, FileDiff, Rows3 } from "lucide-react";
import { cn } from "@/lib/utils";
import { KIND_INFO, type ParsedConfig } from "../config-parser";
import { compareConfigs, diffLines, diffSummary, type DiffRow } from "../config-diff";

type FileItem = { fileName: string; parsed: ParsedConfig; text?: string };

/** Primeiro par do mesmo tipo (ex.: dois domain.xml); senão, os dois primeiros. */
function defaultPair(files: FileItem[]): [number, number] {
  for (let i = 0; i < files.length; i++)
    for (let j = i + 1; j < files.length; j++) if (files[i].parsed.kind === files[j].parsed.kind) return [i, j];
  return [0, 1];
}

const STATUS = {
  diferente: { label: "Diferente", row: "border-l-warning bg-warning-soft/50", chip: "border-warning-line bg-warning-soft text-warning" },
  "so-a": { label: "Só em A", row: "border-l-danger bg-danger/5", chip: "border-danger/40 bg-danger/10 text-danger" },
  "so-b": { label: "Só em B", row: "border-l-accent bg-accent/5", chip: "border-accent/40 bg-accent/10 text-accent" },
  igual: { label: "Igual", row: "border-l-transparent", chip: "border-border bg-surface-2 text-muted" },
} as const;

/**
 * Compara dois arquivos de configuração: por assunto (com as diferenças naturais entre ambientes
 * separadas) ou linha a linha. Tudo no navegador.
 */
export function ConfigCompare({ files, initialView = "assunto" }: { files: FileItem[]; initialView?: "assunto" | "texto" }) {
  const [pair, setPair] = useState<[number, number]>(() => defaultPair(files));
  const [labels, setLabels] = useState<[string, string]>(["", ""]);
  const [view, setView] = useState<"assunto" | "texto">(initialView);
  const [showExpected, setShowExpected] = useState(false);
  const [showEqual, setShowEqual] = useState(false);

  const ia = Math.min(pair[0], files.length - 1);
  const ib = Math.min(pair[1], files.length - 1);
  const a = files[ia];
  const b = files[ib];
  const sections = useMemo(() => (a && b ? compareConfigs(a.parsed, b.parsed) : []), [a, b]);
  const summary = diffSummary(sections);
  const hunks = useMemo(() => (view === "texto" && a?.text && b?.text ? diffLines(a.text, b.text) : undefined), [view, a, b]);

  if (files.length < 2) {
    return (
      <div className="rounded-xl bg-surface p-6 text-center text-sm text-muted shadow-sm">
        Envie pelo menos dois arquivos para comparar (ex.: o domain.xml de produção e o de homologação).
      </div>
    );
  }
  const nameA = labels[0].trim() || "A";
  const nameB = labels[1].trim() || "B";
  const option = (f: FileItem, i: number) => `${i + 1}. ${f.fileName} (${KIND_INFO[f.parsed.kind].label})`;

  return (
    <div className="space-y-4">
      {/* Escolha dos arquivos */}
      <section className="rounded-xl bg-surface p-4 shadow-sm">
        <div className="grid items-end gap-3 @3xl/main:grid-cols-[1fr_auto_1fr]">
          {([0, 1] as const).map((side) => (
            <div key={side} className={cn("min-w-0 space-y-1.5", side === 1 && "@3xl/main:order-3")}>
              <div className="flex items-center gap-2">
                <span className={cn("grid size-6 shrink-0 place-items-center rounded-md text-xs font-semibold", side === 0 ? "bg-danger/10 text-danger" : "bg-accent/12 text-accent")}>
                  {side === 0 ? "A" : "B"}
                </span>
                <input
                  value={labels[side]}
                  onChange={(e) => setLabels((l) => (side === 0 ? [e.target.value, l[1]] : [l[0], e.target.value]))}
                  maxLength={40}
                  aria-label={`Nome do lado ${side === 0 ? "A" : "B"}`}
                  placeholder={side === 0 ? "Ex.: Produção" : "Ex.: Homologação"}
                  className="h-7 min-w-0 flex-1 rounded-md bg-surface-2/60 px-2 text-xs font-medium focus:ring-2 focus:ring-accent focus:outline-none"
                />
              </div>
              <select
                value={side === 0 ? ia : ib}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setPair((p) => (side === 0 ? [v, p[1]] : [p[0], v]));
                }}
                aria-label={`Arquivo do lado ${side === 0 ? "A" : "B"}`}
                className="h-9 w-full rounded-lg border border-border bg-surface px-2 text-sm"
              >
                {files.map((f, i) => (
                  <option key={i} value={i}>
                    {option(f, i)}
                  </option>
                ))}
              </select>
            </div>
          ))}
          <button
            type="button"
            onClick={() => {
              setPair([ib, ia]);
              setLabels(([x, y]) => [y, x]);
            }}
            title="Inverter A e B"
            aria-label="Inverter A e B"
            className="mx-auto grid size-9 place-items-center rounded-lg border border-border text-muted transition-colors hover:bg-surface-2 hover:text-foreground @3xl/main:order-2"
          >
            <ArrowLeftRight className="size-4" aria-hidden />
          </button>
        </div>
        {ia === ib && <p className="mt-2 text-xs text-warning">Os dois lados apontam para o mesmo arquivo.</p>}
        {a && b && a.parsed.kind !== b.parsed.kind && (
          <p className="mt-2 text-xs text-warning">
            Os arquivos são de tipos diferentes ({KIND_INFO[a.parsed.kind].label} × {KIND_INFO[b.parsed.kind].label}): só os
            assuntos que os dois têm são comparáveis.
          </p>
        )}
      </section>

      {/* Placar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2 text-xs">
          <Count n={summary.different} label={summary.different === 1 ? "diferença" : "diferenças"} cls={STATUS.diferente.chip} />
          <Count n={summary.onlyA} label={`só em ${nameA}`} cls={STATUS["so-a"].chip} />
          <Count n={summary.onlyB} label={`só em ${nameB}`} cls={STATUS["so-b"].chip} />
          <Count n={summary.expected} label="esperadas (IP, servidor, banco)" cls="border-border bg-surface text-muted" />
          <Count n={summary.equal} label={summary.equal === 1 ? "igual" : "iguais"} cls="border-border bg-surface text-muted" />
        </div>
        <div role="tablist" aria-label="Visão da comparação" className="inline-flex rounded-lg bg-surface-2/70 p-0.5 text-xs">
          {(
            [
              ["assunto", "Por assunto", Rows3],
              ["texto", "Texto (linha a linha)", Columns2],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={view === id}
              onClick={() => setView(id)}
              className={cn("inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 transition-colors", view === id ? "bg-surface font-medium shadow-sm" : "text-muted hover:text-foreground")}
            >
              <Icon className="size-3.5" aria-hidden />
              {label}
            </button>
          ))}
        </div>
      </div>

      {view === "assunto" ? (
        <>
          <div className="flex flex-wrap gap-4 text-xs text-muted">
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={showExpected} onChange={(e) => setShowExpected(e.target.checked)} className="accent-[var(--accent)]" />
              Mostrar diferenças esperadas
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={showEqual} onChange={(e) => setShowEqual(e.target.checked)} className="accent-[var(--accent)]" />
              Mostrar itens iguais
            </label>
          </div>
          {summary.different + summary.onlyA + summary.onlyB === 0 && (
            <p className="rounded-lg bg-success/10 px-3 py-2.5 text-sm text-success">
              Nenhuma diferença de configuração{summary.expected > 0 ? "; só as esperadas entre ambientes ou nós (endereços, servidor, banco)." : "."}
            </p>
          )}
          {sections.map((s) => {
            const rows = s.rows.filter((r) => (r.status === "igual" ? showEqual : !r.expected || showExpected));
            if (rows.length === 0) return null;
            const changed = s.rows.filter((r) => r.status !== "igual" && !r.expected).length;
            return (
              <section key={s.id} className="rounded-xl bg-surface p-4 shadow-sm">
                <h3 className="mb-2 flex items-center justify-between text-sm font-semibold">
                  {s.title}
                  {changed > 0 && <span className="text-xs font-normal text-warning">{changed} {changed === 1 ? "diferença" : "diferenças"}</span>}
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[36rem] table-fixed text-left text-xs">
                    <thead className="text-[11px] tracking-wide text-muted uppercase">
                      <tr>
                        <th className="w-[32%] py-1.5 pr-3 font-medium">Item</th>
                        <th className="py-1.5 pr-3 font-medium">{nameA}</th>
                        <th className="py-1.5 pr-3 font-medium">{nameB}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <CompareRow key={r.key} r={r} />
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })}
        </>
      ) : (
        <TextDiff hunks={hunks} nameA={nameA} nameB={nameB} missingText={!a?.text || !b?.text} />
      )}
    </div>
  );
}

function Count({ n, label, cls }: { n: number; label: string; cls: string }) {
  return (
    <span className={cn("rounded-full border px-2.5 py-1 font-medium tabular-nums", n === 0 ? "border-border bg-surface text-muted" : cls)}>
      {n} {label}
    </span>
  );
}

function CompareRow({ r }: { r: DiffRow }) {
  const st = STATUS[r.status];
  return (
    <tr className={cn("border-l-4 align-top", r.expected ? "border-l-border text-muted" : st.row)}>
      <td className="py-1.5 pr-3 pl-2">
        <p className="font-medium break-words">{r.label}</p>
        {r.status !== "igual" && (
          <span className={cn("mt-0.5 inline-block rounded border px-1 text-[10px]", r.expected ? "border-border text-muted" : st.chip)}>
            {r.expected ? "esperada" : st.label}
          </span>
        )}
      </td>
      <td className="py-1.5 pr-3 font-mono break-all">{r.a ?? <span className="text-muted">—</span>}</td>
      <td className="py-1.5 pr-3 font-mono break-all">{r.b ?? <span className="text-muted">—</span>}</td>
    </tr>
  );
}

function TextDiff({
  hunks,
  nameA,
  nameB,
  missingText,
}: {
  hunks: ReturnType<typeof diffLines> | undefined;
  nameA: string;
  nameB: string;
  missingText: boolean;
}) {
  if (missingText) {
    return <p className="rounded-xl bg-surface p-4 text-sm text-muted shadow-sm">Esta análise foi salva antes da comparação por texto. Envie os arquivos de novo para ver a diferença linha a linha.</p>;
  }
  if (hunks === null) {
    return <p className="rounded-xl bg-surface p-4 text-sm text-muted shadow-sm">Os arquivos são grandes demais para comparar linha a linha no navegador. Use a visão por assunto.</p>;
  }
  if (!hunks || hunks.length === 0) {
    return <p className="rounded-xl bg-success/10 p-4 text-sm text-success">Os textos são iguais (desconsiderando linhas em branco e espaços nas pontas).</p>;
  }
  const removed = hunks.flatMap((h) => h.lines).filter((l) => l.kind === "removida").length;
  const added = hunks.flatMap((h) => h.lines).filter((l) => l.kind === "adicionada").length;
  return (
    <section className="rounded-xl bg-surface p-4 shadow-sm">
      <h3 className="mb-2 flex flex-wrap items-center gap-3 text-sm font-semibold">
        <FileDiff className="size-4 text-accent" aria-hidden />
        {hunks.length} {hunks.length === 1 ? "trecho diferente" : "trechos diferentes"}
        <span className="text-xs font-normal text-danger">− {removed} só em {nameA}</span>
        <span className="text-xs font-normal text-success">+ {added} só em {nameB}</span>
      </h3>
      <p className="mb-3 text-xs text-muted">Linhas em branco e espaços nas pontas são ignorados. Os números são as linhas originais de cada arquivo.</p>
      <div className="space-y-3">
        {hunks.map((h, i) => (
          <div key={i} className="overflow-x-auto rounded-lg border border-border font-mono text-[11px] leading-5">
            {h.lines.map((l, k) => (
              <div
                key={k}
                className={cn(
                  "grid grid-cols-[3rem_3rem_1rem_1fr]",
                  l.kind === "removida" && "bg-danger/10 text-danger",
                  l.kind === "adicionada" && "bg-success/10 text-success",
                )}
              >
                <span className="pr-2 text-right text-muted select-none">{l.a ?? ""}</span>
                <span className="pr-2 text-right text-muted select-none">{l.b ?? ""}</span>
                <span className="select-none">{l.kind === "removida" ? "−" : l.kind === "adicionada" ? "+" : ""}</span>
                <span className="pr-3 whitespace-pre">{l.text}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
