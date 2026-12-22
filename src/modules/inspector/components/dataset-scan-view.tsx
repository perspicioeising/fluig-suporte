"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { AlertTriangle, Code2, FileText, History, LoaderCircle, Play, RefreshCw, ScanSearch, Search, Sparkles } from "lucide-react";
import { CopyButton } from "@/components/ui/copy-button";
import { Skeleton } from "@/components/ui/skeleton";
import { Markdown } from "@/modules/assistant/components/markdown";
import { SourcesList } from "@/modules/assistant/components/sources-list";
import type { Source } from "@/modules/assistant/types";
import { cn } from "@/lib/utils";
import { datasetHistory, explainDataset, loadDataset, scanDatasets, type DatasetVersion, type ScanOutcome } from "../dataset-scan-actions";
import { datasetMarkdown, describeDataset, inventoryMarkdown, linkCodeLines, usedByMap, type AlertLevel, type DatasetItem } from "../dataset-scan";
import { loadDevtools, saveDevtools } from "../persistence";

const field = "rounded-lg bg-surface px-3 py-2 text-sm ring-1 ring-border transition placeholder:text-muted focus:ring-2 focus:ring-accent focus:outline-none";
const LEVEL: Record<AlertLevel, { label: string; cls: string }> = {
  alto: { label: "Alto", cls: "bg-danger/10 text-danger" },
  medio: { label: "Médio", cls: "bg-warning-soft text-warning" },
  baixo: { label: "Baixo", cls: "bg-surface-2 text-muted" },
};

type Filter = "todos" | "alerta" | "banco" | "servico" | "grava" | "sincronizado" | "inativo" | "sem-codigo";
const FILTERS: { id: Filter; label: string; test: (i: DatasetItem) => boolean }[] = [
  { id: "todos", label: "Todos", test: () => true },
  { id: "alerta", label: "Alerta alto", test: (i) => !!i.analysis?.alerts.some((a) => a.level === "alto") },
  { id: "banco", label: "Banco direto", test: (i) => !!i.analysis && (i.analysis.jdbc.length > 0 || i.analysis.tables.length > 0) },
  { id: "servico", label: "Serviço/integração", test: (i) => !!i.analysis && (i.analysis.services.length > 0 || i.analysis.urls.length > 0) },
  { id: "grava", label: "Grava dados", test: (i) => !!i.analysis?.writes.length },
  { id: "sincronizado", label: "Sincronizado", test: (i) => !!i.analysis?.synced || i.offline },
  { id: "inativo", label: "Inativo", test: (i) => !i.active },
  { id: "sem-codigo", label: "Sem código", test: (i) => !i.code },
];

type Detail = { history?: DatasetVersion[] | string; explanation?: { text: string; sources: Source[] } | string };
type Saved = { outcome: ScanOutcome | null; selected: string | null };

/**
 * Raio-X de datasets: varre os datasets customizados do ambiente (código lido pela API, somente
 * leitura) e mostra o que cada um faz, do que depende, quem o usa e os riscos. A explicação em
 * linguagem de negócio, com IA, é sob demanda.
 */
export function DatasetScanView({ environmentId, onTest }: { environmentId: string; onTest: (datasetId: string) => void }) {
  const [outcome, setOutcome] = useState<ScanOutcome | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("todos");
  const [term, setTerm] = useState("");
  const [details, setDetails] = useState<Record<string, Detail>>({});
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const restored = useRef(false);

  useEffect(() => {
    const t = setTimeout(() => {
      restored.current = true;
      const saved = loadDevtools<Saved>("raio-x", environmentId);
      if (saved?.outcome) setOutcome(saved.outcome);
      if (saved?.selected) setSelected(saved.selected);
    }, 0);
    return () => clearTimeout(t);
  }, [environmentId]);

  useEffect(() => {
    if (!restored.current || !outcome) return;
    saveDevtools("raio-x", environmentId, { outcome, selected } satisfies Saved);
  }, [environmentId, outcome, selected]);

  const items = useMemo(() => (outcome?.ok ? outcome.items : []), [outcome]);
  const usedBy = useMemo(() => usedByMap(items), [items]);
  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.id, items.filter(f.test).length])) as Record<Filter, number>, [items]);
  const shown = useMemo(() => {
    const t = term.trim().toLowerCase();
    const test = FILTERS.find((f) => f.id === filter)!.test;
    return items.filter((i) => test(i) && (!t || i.id.toLowerCase().includes(t) || (i.description ?? "").toLowerCase().includes(t)));
  }, [items, filter, term]);
  const current = items.find((i) => i.id === selected) ?? null;

  function scan() {
    start(async () => {
      const r = await scanDatasets(environmentId);
      setOutcome(r);
      setDetails({});
      if (r.ok && !r.items.some((i) => i.id === selected)) setSelected(r.items[0]?.id ?? null);
    });
  }

  function replaceItem(item: DatasetItem) {
    setOutcome((o) => (o?.ok ? { ...o, items: o.items.map((i) => (i.id === item.id ? item : i)) } : o));
  }
  const patchDetail = (id: string, patch: Detail) => setDetails((d) => ({ ...d, [id]: { ...d[id], ...patch } }));

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <section className="flex flex-wrap items-center gap-3 rounded-xl bg-surface p-4 shadow-sm">
        <div className="min-w-64 flex-1">
          <p className="text-sm font-medium">Raio-X de datasets</p>
          <p className="text-xs text-muted">
            Lê o código dos datasets customizados do ambiente (só leitura) e mostra o que cada um faz, de onde busca os dados, quem depende
            dele e os riscos. Senhas escritas no código aparecem como ••••.
          </p>
        </div>
        <button
          type="button"
          onClick={scan}
          disabled={pending}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition active:scale-[0.98] hover:opacity-90 disabled:opacity-60"
        >
          {pending ? <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : <ScanSearch className="size-4" aria-hidden />}
          {outcome?.ok ? "Varrer de novo" : "Varrer datasets"}
        </button>
      </section>

      {pending && !outcome?.ok && (
        <div className="space-y-3" role="status" aria-label="Lendo os datasets customizados">
          <p className="text-sm text-muted">Lendo os datasets customizados do ambiente…</p>
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-72 rounded-xl" />
        </div>
      )}
      {outcome && !outcome.ok && <p role="alert" className="rounded-xl bg-danger/10 px-4 py-3 text-sm text-danger">{outcome.error}</p>}

      {outcome?.ok && (
        <div className={cn("space-y-3", pending && "opacity-60 transition-opacity")}>
          {outcome.notes.map((n) => (
            <p key={n} className="rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning">{n}</p>
          ))}
          {items.length === 0 ? (
            <p className="rounded-xl bg-surface p-6 text-center text-sm text-muted">Este ambiente não tem datasets customizados.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                {FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={filter === f.id}
                    onClick={() => setFilter(f.id)}
                    disabled={counts[f.id] === 0 && f.id !== "todos"}
                    className={cn(
                      "rounded-full px-2.5 py-1 text-xs transition-colors disabled:opacity-40",
                      filter === f.id ? "bg-primary text-primary-foreground" : "bg-surface-2 text-muted hover:text-foreground",
                    )}
                  >
                    {f.label} <span className="tabular-nums">{counts[f.id]}</span>
                  </button>
                ))}
                <span className="ml-auto text-xs text-muted">{(outcome.durationMs / 1000).toFixed(1)} s</span>
                <CopyButton text={inventoryMarkdown(shown)} label="Copiar inventário" />
              </div>

              <div className="grid gap-3 lg:grid-cols-[minmax(16rem,22rem)_1fr]">
                <div className="space-y-2 rounded-xl bg-surface p-3 shadow-sm">
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
                    <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Filtrar por nome ou descrição" aria-label="Filtrar datasets" className={cn(field, "h-9 w-full pl-9")} />
                  </div>
                  <ul className="max-h-[36rem] space-y-1 overflow-y-auto pr-1" aria-label="Datasets customizados">
                    {shown.map((i) => {
                      const high = i.analysis?.alerts.filter((a) => a.level === "alto").length ?? 0;
                      return (
                        <li key={i.id}>
                          <button
                            type="button"
                            onClick={() => setSelected(i.id)}
                            aria-current={selected === i.id}
                            className={cn("w-full rounded-lg px-3 py-2 text-left transition-colors", selected === i.id ? "bg-accent/15" : "hover:bg-surface-2")}
                          >
                            <span className="flex items-center gap-2">
                              <span className={cn("min-w-0 flex-1 truncate font-mono text-xs", !i.active && "text-muted line-through")}>{i.id}</span>
                              {high > 0 && (
                                <span className="inline-flex items-center gap-0.5 rounded-full bg-danger/10 px-1.5 text-[10px] font-medium text-danger" title={`${high} alerta(s) alto(s)`}>
                                  <AlertTriangle className="size-3" aria-hidden />
                                  {high}
                                </span>
                              )}
                            </span>
                            {i.description && <span className="block truncate text-[11px] text-muted">{i.description}</span>}
                          </button>
                        </li>
                      );
                    })}
                    {shown.length === 0 && <li className="px-3 py-4 text-center text-xs text-muted">Nenhum dataset com esse filtro.</li>}
                  </ul>
                </div>

                {current ? (
                  <DatasetDetail
                    key={current.id}
                    item={current}
                    usedBy={usedBy.get(current.id) ?? []}
                    known={new Set(items.map((i) => i.id.toLowerCase()))}
                    detail={details[current.id] ?? {}}
                    busy={busy}
                    onSelect={(id) => {
                      const hit = items.find((i) => i.id.toLowerCase() === id.toLowerCase());
                      if (hit) setSelected(hit.id);
                    }}
                    onTest={() => onTest(current.id)}
                    onReload={() =>
                      run("reload", async () => {
                        const r = await loadDataset(environmentId, current.id);
                        if (r.ok) replaceItem(r.item);
                        else patchDetail(current.id, { explanation: r.error });
                      })
                    }
                    onHistory={() =>
                      run("history", async () => {
                        const r = await datasetHistory(environmentId, current.id);
                        patchDetail(current.id, { history: r.ok ? r.versions : r.error });
                      })
                    }
                    onExplain={() =>
                      run("explain", async () => {
                        const r = await explainDataset(environmentId, current.id);
                        patchDetail(current.id, { explanation: r.ok ? { text: r.text, sources: r.sources } : r.error });
                      })
                    }
                  />
                ) : (
                  <p className="rounded-xl bg-surface p-6 text-center text-sm text-muted">Escolha um dataset na lista.</p>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function Chips({ title, values, mono = true, onPick, known }: { title: string; values: string[]; mono?: boolean; onPick?: (v: string) => void; known?: Set<string> }) {
  if (values.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-muted">{title}</p>
      <div className="flex flex-wrap gap-1.5">
        {values.map((v) =>
          onPick && known?.has(v.toLowerCase()) ? (
            <button key={v} type="button" onClick={() => onPick(v)} className={cn("rounded-full bg-accent/10 px-2.5 py-0.5 text-xs text-accent hover:underline", mono && "font-mono")}>
              {v}
            </button>
          ) : (
            <span key={v} className={cn("max-w-full truncate rounded-full bg-surface-2 px-2.5 py-0.5 text-xs", mono && "font-mono")} title={v}>
              {v}
            </span>
          ),
        )}
      </div>
    </div>
  );
}

function DatasetDetail({
  item,
  usedBy,
  known,
  detail,
  busy,
  onSelect,
  onTest,
  onReload,
  onHistory,
  onExplain,
}: {
  item: DatasetItem;
  usedBy: string[];
  known: Set<string>;
  detail: Detail;
  busy: string | null;
  onSelect: (id: string) => void;
  onTest: () => void;
  onReload: () => void;
  onHistory: () => void;
  onExplain: () => void;
}) {
  const a = item.analysis;
  const [codeOpen, setCodeOpen] = useState(false);
  const [focusLine, setFocusLine] = useState<number | null>(null);
  const alertLines = useMemo(() => new Set((a?.alerts ?? []).map((x) => x.line).filter((n): n is number => n !== null)), [a]);
  const explanation = typeof detail.explanation === "object" ? detail.explanation : null;
  const doc = datasetMarkdown(item, usedBy, explanation?.text ?? null);

  useEffect(() => {
    if (focusLine === null) return;
    document.getElementById(`ds-line-${focusLine}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [focusLine]);

  const btn = "inline-flex h-8 items-center gap-1.5 rounded-lg bg-surface-2 px-3 text-xs font-medium text-foreground transition active:scale-[0.98] hover:bg-border/70 disabled:pointer-events-none disabled:opacity-50";

  return (
    <article className="min-w-0 space-y-4 rounded-xl bg-surface p-5 shadow-sm">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-mono text-base font-semibold break-all">{item.id}</h3>
          {!item.active && <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-muted">inativo</span>}
          {(a?.synced || item.offline) && <span className="rounded-full bg-accent/10 px-2 py-0.5 text-[11px] text-accent">sincronizado</span>}
          {item.mobileCache && <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-muted">cache no mobile</span>}
          {item.syncError && <span className="rounded-full bg-danger/10 px-2 py-0.5 text-[11px] text-danger" title={item.syncError}>falha na sincronização</span>}
        </div>
        {item.description && <p className="text-sm text-muted">{item.description}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={onTest} className={btn}>
            <Play className="size-3.5" aria-hidden /> Testar no Dataset
          </button>
          <button type="button" onClick={onExplain} disabled={!item.code || busy !== null} className={btn}>
            {busy === "explain" ? <LoaderCircle className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden /> : <Sparkles className="size-3.5" aria-hidden />}
            {explanation ? "Explicar de novo" : "Explicar com IA"}
          </button>
          <CopyButton text={doc} label="Copiar documentação" />
          <button type="button" onClick={onReload} disabled={busy !== null} className={btn}>
            {busy === "reload" ? <LoaderCircle className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden /> : <RefreshCw className="size-3.5" aria-hidden />}
            {item.code ? "Recarregar" : "Carregar código"}
          </button>
        </div>
      </header>

      {!a ? (
        <p className="rounded-lg bg-surface-2 px-3 py-3 text-sm text-muted">{item.codeError ?? "Código indisponível."}</p>
      ) : (
        <>
          <section className="space-y-1 rounded-lg bg-surface-2/60 p-3">
            <p className="text-xs font-semibold tracking-wide text-muted uppercase">O que faz (pelo código)</p>
            <p className="text-sm">{describeDataset(a)}</p>
          </section>

          {busy === "explain" && (
            <p role="status" className="flex items-center gap-2 text-sm text-muted">
              <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> Lendo o código e escrevendo a explicação…
            </p>
          )}
          {typeof detail.explanation === "string" && <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{detail.explanation}</p>}
          {explanation && (
            <section className="space-y-2 rounded-xl border border-accent/30 bg-accent/5 p-4">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-accent uppercase">
                <Sparkles className="size-3.5" aria-hidden /> Explicação (IA)
              </p>
              <div
                onClickCapture={(e) => {
                  const href = (e.target as HTMLElement).closest("a")?.getAttribute("href") ?? "";
                  const m = /^#ds-line-(\d+)$/.exec(href);
                  if (m) {
                    e.preventDefault();
                    e.stopPropagation();
                    setCodeOpen(true);
                    setFocusLine(Number(m[1]));
                  }
                }}
              >
                <Markdown text={linkCodeLines(explanation.text, a.lines)} sources={explanation.sources} />
              </div>
              {explanation.sources.some((s) => s.cited) && <SourcesList sources={explanation.sources} />}
              <p className="text-[11px] text-muted">Gerada a partir do código, com senhas ocultadas. A IA pode errar: confira as linhas citadas.</p>
            </section>
          )}

          {a.alerts.length > 0 && (
            <section className="space-y-2">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted uppercase">
                <AlertTriangle className="size-3.5" aria-hidden /> Alertas
              </p>
              <ul className="space-y-1.5">
                {a.alerts.map((al) => (
                  <li key={al.code} className="flex items-start gap-2 text-sm">
                    <span className={cn("mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium", LEVEL[al.level].cls)}>{LEVEL[al.level].label}</span>
                    <span className="min-w-0 flex-1">
                      {al.message}
                      {al.line !== null && (
                        <button
                          type="button"
                          onClick={() => {
                            setCodeOpen(true);
                            setFocusLine(al.line);
                          }}
                          className="ml-1.5 font-mono text-xs text-accent hover:underline"
                        >
                          linha {al.line}
                        </button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Chips title="Colunas devolvidas" values={a.columns} />
            <Chips title="Filtros (constraints) lidos" values={a.constraints} />
            <Chips title="Depende dos datasets" values={a.datasets} onPick={onSelect} known={known} />
            <Chips title="Usado pelos datasets" values={usedBy} onPick={onSelect} known={known} />
            <Chips title="Serviços do Fluig" values={a.services} />
            <Chips title="Conexões de banco" values={a.jdbc} />
            <Chips title="Tabelas" values={a.tables} />
            <Chips title="Endereços" values={a.urls} />
            <Chips title="APIs do Fluig" values={a.sdk} />
            <Chips title="Gravações" values={a.writes} />
          </div>
          {a.dynamicDatasets && <p className="text-xs text-muted">Também chama dataset com o nome numa variável: essa dependência não aparece acima.</p>}
          {usedBy.length === 0 && (
            <p className="text-xs text-muted">
              Nenhum outro dataset customizado chama este. Formulários, processos e widgets também podem usá-lo; isso não aparece aqui.
            </p>
          )}
        </>
      )}

      <section className="space-y-2">
        <div className="flex items-center gap-2">
          <button type="button" onClick={onHistory} disabled={busy !== null} className={btn}>
            {busy === "history" ? <LoaderCircle className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden /> : <History className="size-3.5" aria-hidden />}
            Histórico de versões
          </button>
        </div>
        {typeof detail.history === "string" && <p className="text-xs text-danger">{detail.history}</p>}
        {Array.isArray(detail.history) &&
          (detail.history.length === 0 ? (
            <p className="text-xs text-muted">Sem versões registradas.</p>
          ) : (
            <ul className="space-y-1 text-xs">
              {detail.history.map((v) => (
                <li key={v.version} className="flex flex-wrap gap-x-3 rounded-md bg-surface-2/60 px-3 py-1.5">
                  <span className="font-mono">v{v.version}</span>
                  <span className="text-muted">{v.updateTime ? new Date(v.updateTime).toLocaleString("pt-BR") : "—"}</span>
                  <span>{v.userName ?? "—"}</span>
                  {v.status && <span className="text-muted">{v.status === "PUBLISHED" ? "publicada" : v.status === "DRAFT" ? "rascunho" : v.status}</span>}
                </li>
              ))}
            </ul>
          ))}
      </section>

      {item.code && (
        <details open={codeOpen} onToggle={(e) => setCodeOpen((e.target as HTMLDetailsElement).open)} className="rounded-lg bg-surface-2/40">
          <summary className="flex cursor-pointer items-center gap-2 px-3 py-2 text-xs font-medium">
            <Code2 className="size-3.5" aria-hidden /> Código ({a?.lines ?? item.code.split("\n").length} linhas)
            <span className="ml-auto" onClick={(e) => e.stopPropagation()}>
              <CopyButton text={item.code} label="Copiar código" />
            </span>
          </summary>
          <pre className="max-h-[32rem] overflow-auto px-2 pb-3 font-mono text-[11px] leading-relaxed">
            {item.code.split("\n").map((l, i) => (
              <div key={i} id={`ds-line-${i + 1}`} className={cn(alertLines.has(i + 1) && "bg-danger/10", focusLine === i + 1 && "bg-accent/20")}>
                <span className="mr-3 inline-block w-10 text-right text-muted select-none">{i + 1}</span>
                {l.replace(/\r$/, "")}
              </div>
            ))}
          </pre>
        </details>
      )}
      <p className="flex items-center gap-1.5 text-[11px] text-muted">
        <FileText className="size-3" aria-hidden />
        Análise por regra a partir do código. Formulários e processos que usam o dataset ainda não entram.
      </p>
    </article>
  );
}
