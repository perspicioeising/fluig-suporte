"use client";

import { useMemo, useState } from "react";
import { ArrowLeftRight, ChevronRight, Columns2, FileDiff, ListTree, Rows3 } from "lucide-react";
import { cn } from "@/lib/utils";
import { CollapsibleGroup, CollapsiblePanel, ExpandAllToggle } from "@/components/ui/collapsible-panel";
import { Tabs } from "@/components/ui/tabs";
import { KIND_INFO, type ParsedConfig } from "../config-parser";
import { compareConfigs, diffLines, diffSummary, type DiffHunk, type DiffRow, type LineOp } from "../config-diff";

type FileItem = { fileName: string; parsed: ParsedConfig; text?: string; label?: string; displayName?: string };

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
  // Assuntos em acordeão: abrem os que têm diferença; "Expandir/Recolher todos" força o grupo.
  const [expand, setExpand] = useState<{ open: boolean; nonce: number } | null>(null);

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
  // Nome do lado: o digitado aqui, senão a identificação do arquivo, senão A/B.
  const nameA = labels[0].trim() || a?.label?.trim() || "A";
  const nameB = labels[1].trim() || b?.label?.trim() || "B";
  const option = (f: FileItem, i: number) => {
    const name = f.displayName ?? f.fileName;
    const kind = KIND_INFO[f.parsed.kind].label;
    return `${i + 1}. ${name}${name === kind ? "" : ` (${kind})`}`;
  };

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
                  placeholder={(side === 0 ? a : b)?.label?.trim() || (side === 0 ? "Ex.: Produção" : "Ex.: Homologação")}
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
        {view === "assunto" ? (
        <div className="flex flex-wrap gap-2 text-xs">
          <Count n={summary.different} label={summary.different === 1 ? "diferente" : "diferentes"} cls={STATUS.diferente.chip} />
          <Count n={summary.onlyA} label={`só em ${nameA}`} cls={STATUS["so-a"].chip} />
          <Count n={summary.onlyB} label={`só em ${nameB}`} cls={STATUS["so-b"].chip} />
          <Count n={summary.expected} label="esperadas (IP, servidor, banco)" cls="border-border bg-surface text-muted" />
          <Count n={summary.equal} label={summary.equal === 1 ? "igual" : "iguais"} cls="border-border bg-surface text-muted" />
        </div>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-2">
          {view === "assunto" && (
            <ExpandAllToggle open={expand?.open ?? false} onChange={(open) => setExpand((e) => ({ open, nonce: (e?.nonce ?? 0) + 1 }))} />
          )}
          <Tabs
            label="Visão da comparação"
            variant="segment"
            items={[
              { id: "assunto" as const, label: "Por assunto", icon: Rows3 },
              { id: "texto" as const, label: "Texto (linha a linha)", icon: Columns2 },
            ]}
            value={view}
            onChange={setView}
          />
        </div>
      </div>

      {view === "assunto" ? (
        <>
          <p className="text-xs text-muted">
            Compara os valores interpretados de cada item, pelo nome (memória, datasources, filas, portas, HTTPS, logs,
            propriedades), independentemente da posição no arquivo. Mudanças fora desses assuntos aparecem só na visão Texto.
          </p>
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
          {(() => {
            const panels = sections.map((s) => {
            const rows = s.rows.filter((r) => (r.status === "igual" ? showEqual : !r.expected || showExpected));
            if (rows.length === 0) return null;
            const changed = s.rows.filter((r) => r.status !== "igual" && !r.expected).length;
            const expected = rows.filter((r) => r.expected && r.status !== "igual").length;
            return (
              <CollapsiblePanel
                key={s.id}
                title={s.title}
                icon={ListTree}
                defaultOpen={changed > 0}
                aside={
                  <span className="flex items-center gap-1.5 text-[11px]">
                    {changed > 0 && <span className={cn("rounded-full border px-2 py-0.5 font-medium tabular-nums", STATUS.diferente.chip)}>{changed} {changed === 1 ? "diferença" : "diferenças"}</span>}
                    {expected > 0 && <span className="rounded-full border border-border px-2 py-0.5 text-muted tabular-nums">{expected} esperada{expected > 1 ? "s" : ""}</span>}
                    {changed === 0 && expected === 0 && <span className="text-muted">sem diferenças</span>}
                  </span>
                }
              >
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
              </CollapsiblePanel>
            );
            });
            return expand ? (
              <CollapsibleGroup key={expand.nonce} open={expand.open}>
                <div className="space-y-4">{panels}</div>
              </CollapsibleGroup>
            ) : (
              <div className="space-y-4">{panels}</div>
            );
          })()}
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

/** Linha sem IPs e números: duas linhas iguais assim só mudam endereço ou identificador. */
const onlyNumbers = (t: string) =>
  t
    .replace(/\b(?:[0-9a-f]{1,4}:){2,7}[0-9a-f]{0,4}(?:%[\w.]+)?/gi, "#") // IPv6 (ex.: fe80:0:0:0:250:56ff:fe85:44ff%ens192)
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, "#")
    .replace(/\d+/g, "#");

/** Trecho cujas mudanças, pareadas (removida × adicionada), só diferem em IPs/números. */
function isNumericOnly(lines: LineOp[]): boolean {
  const removed = lines.filter((l) => l.kind === "removida");
  const added = lines.filter((l) => l.kind === "adicionada");
  return removed.length > 0 && removed.length === added.length && removed.every((r, i) => onlyNumbers(r.text) === onlyNumbers(added[i].text));
}

const HUNKS_PAGE = 15;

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
  const [hideNumeric, setHideNumeric] = useState(true);
  const [limit, setLimit] = useState(HUNKS_PAGE);
  const [openAll, setOpenAll] = useState<{ open: boolean; nonce: number }>({ open: true, nonce: 0 });
  if (missingText) {
    return <p className="rounded-xl bg-surface p-4 text-sm text-muted shadow-sm">Esta análise foi salva antes da comparação por texto. Envie os arquivos de novo para ver a diferença linha a linha.</p>;
  }
  if (hunks === null) {
    return <p className="rounded-xl bg-surface p-4 text-sm text-muted shadow-sm">Os arquivos são grandes demais para comparar linha a linha no navegador. Use a visão por assunto.</p>;
  }
  if (!hunks || hunks.length === 0) {
    return <p className="rounded-xl bg-success/10 p-4 text-sm text-success">Os textos são iguais (desconsiderando linhas em branco e espaços nas pontas).</p>;
  }
  const numeric = hunks.filter((h) => isNumericOnly(h.lines)).length;
  const visible = hideNumeric ? hunks.filter((h) => !isNumericOnly(h.lines)) : hunks;
  const lines = visible.flatMap((h) => h.lines);
  const removed = lines.filter((l) => l.kind === "removida").length;
  const added = lines.filter((l) => l.kind === "adicionada").length;
  return (
    <section className="rounded-xl bg-surface p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex flex-wrap items-center gap-3 text-sm font-semibold">
          <FileDiff className="size-4 text-accent" aria-hidden />
          {visible.length} {visible.length === 1 ? "trecho diferente" : "trechos diferentes"}
          <span className="text-xs font-normal text-danger">− {removed} só em {nameA}</span>
          <span className="text-xs font-normal text-success">+ {added} só em {nameB}</span>
        </h3>
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
          {numeric > 0 && (
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={hideNumeric} onChange={(e) => setHideNumeric(e.target.checked)} className="accent-[var(--accent)]" />
              Ocultar {numeric} {numeric === 1 ? "trecho" : "trechos"} que só mudam IP ou números
            </label>
          )}
          <button type="button" onClick={() => setOpenAll((o) => ({ open: !o.open, nonce: o.nonce + 1 }))} className="font-medium text-accent hover:underline">
            {openAll.open ? "Recolher todos" : "Expandir todos"}
          </button>
        </div>
      </div>
      <p className="mb-3 text-xs text-muted">
        Compara o texto linha a linha, na ordem do arquivo; linhas em branco e espaços nas pontas são ignorados e os números
        são as linhas originais. Elementos em posições diferentes (ex.: datasources em outra ordem) podem parecer alterados:
        o cabeçalho de cada trecho mostra em qual elemento ele está em cada arquivo, e a visão Por assunto compara cada item
        pelo nome.
      </p>
      {visible.length === 0 && <p className="rounded-lg bg-success/10 px-3 py-2 text-sm text-success">Só há diferenças de IP ou números entre os arquivos.</p>}
      <div className="space-y-2">
        {visible.slice(0, limit).map((h, i) => (
          <Hunk key={`${openAll.nonce}-${i}`} hunk={h} nameA={nameA} nameB={nameB} defaultOpen={openAll.open} />
        ))}
      </div>
      {visible.length > limit && (
        <button type="button" onClick={() => setLimit((l) => l + HUNKS_PAGE)} className="mt-3 h-8 w-full rounded-lg text-xs text-muted transition-colors hover:bg-surface-2 hover:text-foreground">
          Mostrar mais {Math.min(HUNKS_PAGE, visible.length - limit)} de {visible.length - limit} trechos restantes
        </button>
      )}
    </section>
  );
}

function Hunk({ hunk, nameA, nameB, defaultOpen }: { hunk: DiffHunk; nameA: string; nameB: string; defaultOpen: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const lines = hunk.lines;
  const aLines = lines.map((l) => l.a).filter((n): n is number => n !== null);
  const bLines = lines.map((l) => l.b).filter((n): n is number => n !== null);
  const range = (ns: number[]) => (ns.length ? `${ns[0]}–${ns[ns.length - 1]}` : "—");
  const removed = lines.filter((l) => l.kind === "removida").length;
  const added = lines.filter((l) => l.kind === "adicionada").length;
  const ctxA = removed > 0 || !hunk.contextB ? hunk.contextA : null;
  const ctxB = added > 0 || !hunk.contextA ? hunk.contextB : null;
  const context =
    ctxA && ctxB && ctxA !== ctxB ? (
      <span className="min-w-0 truncate">
        <span className="text-danger">{nameA}: {ctxA}</span> <span className="text-muted">×</span> <span className="text-success">{nameB}: {ctxB}</span>
      </span>
    ) : ctxA || ctxB ? (
      <span className="min-w-0 truncate text-foreground/80">em {ctxA ?? ctxB}</span>
    ) : null;
  // Primeira linha alterada: dá uma ideia do assunto do trecho com ele recolhido.
  const first = lines.find((l) => l.kind !== "igual")?.text ?? "";
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="overflow-hidden rounded-lg border border-border">
      <summary className="flex cursor-pointer list-none items-center gap-3 bg-surface-2/50 px-3 py-1.5 text-[11px] [&::-webkit-details-marker]:hidden">
        <ChevronRight className={cn("size-3.5 shrink-0 text-muted transition-transform", open && "rotate-90")} aria-hidden />
        <span className="shrink-0 font-medium tabular-nums">linhas {range(aLines)} × {range(bLines)}</span>
        <span className="shrink-0 text-danger tabular-nums">−{removed}</span>
        <span className="shrink-0 text-success tabular-nums">+{added}</span>
        {context ?? (!open && <span className="min-w-0 truncate font-mono text-muted">{first}</span>)}
      </summary>
      <div className="overflow-x-auto font-mono text-[11px] leading-5">
        {lines.map((l, k) => (
          <div
            key={k}
            className={cn("grid grid-cols-[3rem_3rem_1rem_1fr]", l.kind === "removida" && "bg-danger/10 text-danger", l.kind === "adicionada" && "bg-success/10 text-success")}
          >
            <span className="pr-2 text-right text-muted select-none">{l.a ?? ""}</span>
            <span className="pr-2 text-right text-muted select-none">{l.b ?? ""}</span>
            <span className="select-none">{l.kind === "removida" ? "−" : l.kind === "adicionada" ? "+" : ""}</span>
            <span className="pr-3 whitespace-pre">{l.text}</span>
          </div>
        ))}
      </div>
    </details>
  );
}
