"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, BookOpen, ChevronDown, Code2, Database, FileText, History, LoaderCircle, RefreshCw, ScanSearch, Search, Sparkles } from "lucide-react";
import { CopyButton } from "@/components/ui/copy-button";
import { Skeleton } from "@/components/ui/skeleton";
import { Markdown } from "@/modules/assistant/components/markdown";
import { SourcesList } from "@/modules/assistant/components/sources-list";
import type { Source } from "@/modules/assistant/types";
import { partnerNote, partnerOfDataset } from "@/modules/support/partners";
import { cn } from "@/lib/utils";
import { listDatasets, type DatasetInfo } from "../actions";
import { datasetHistory, explainDataset, loadDataset, scanDatasets, type DatasetVersion, type ScanOutcome } from "../dataset-scan-actions";
import { datasetMarkdown, describeDataset, filterDatasetList, inventoryMarkdown, linkCodeLines, usedByMap, type AlertLevel, type DatasetItem } from "../dataset-scan";
import { ALERT_REFS, refsForDataset, type DatasetRefKey, type ResolvedRef } from "../dataset-docs";
import { loadDevtools, saveDevtools } from "../persistence";
import { DatasetQueryPanel } from "./dataset-query-panel";

const field = "rounded-lg bg-surface px-3 py-2 text-sm ring-1 ring-border transition placeholder:text-muted focus:ring-2 focus:ring-accent focus:outline-none";
const btn =
  "inline-flex h-8 items-center gap-1.5 rounded-lg bg-surface-2 px-3 text-xs font-medium text-foreground transition active:scale-[0.98] hover:bg-border/70 disabled:pointer-events-none disabled:opacity-50";
const LEVEL: Record<AlertLevel, { label: string; cls: string }> = {
  alto: { label: "Alto", cls: "bg-danger/10 text-danger" },
  medio: { label: "Médio", cls: "bg-warning-soft text-warning" },
  baixo: { label: "Baixo", cls: "bg-surface-2 text-muted" },
};

/** Origem do dataset, pelo campo type da API. */
type Origin = "customizado" | "formulario" | "padrao";
const originOf = (type: string | null): Origin => {
  const t = (type ?? "").toUpperCase();
  return t === "CUSTOM" ? "customizado" : t === "GENERATED" || t === "CARD" ? "formulario" : "padrao";
};
const ORIGINS: { id: Origin | "todos"; label: string }[] = [
  { id: "customizado", label: "Customizados" },
  { id: "formulario", label: "Formulários" },
  { id: "padrao", label: "Padrão do Fluig" },
  { id: "todos", label: "Todos" },
];

const ORIGIN_BADGE: Record<Origin, string> = { customizado: "customizado", formulario: "de formulário", padrao: "padrão do Fluig" };

type Entry = { id: string; description: string | null; active: boolean; origin: Origin; item: DatasetItem | null };

/** Filtros do Raio-X (só para os customizados, que têm código). */
type Risk = "alerta" | "banco" | "servico" | "grava" | "sincronizado" | "inativo" | "sem-codigo";
const RISKS: { id: Risk; label: string; test: (e: Entry) => boolean }[] = [
  { id: "alerta", label: "Alerta alto", test: (e) => !!e.item?.analysis?.alerts.some((a) => a.level === "alto") },
  { id: "banco", label: "Banco direto", test: (e) => !!e.item?.analysis && (e.item.analysis.jdbc.length > 0 || e.item.analysis.tables.length > 0 || e.item.analysis.dbAccess) },
  { id: "servico", label: "Serviço/integração", test: (e) => !!e.item?.analysis && (e.item.analysis.services.length > 0 || e.item.analysis.urls.length > 0) },
  { id: "grava", label: "Grava dados", test: (e) => !!e.item?.analysis?.writes.length },
  { id: "sincronizado", label: "Sincronizado", test: (e) => !!e.item?.analysis?.synced || !!e.item?.offline },
  { id: "inativo", label: "Inativo", test: (e) => !e.active },
  { id: "sem-codigo", label: "Sem código", test: (e) => e.origin === "customizado" && !e.item?.code },
];

type Detail = { history?: DatasetVersion[] | string; explanation?: { text: string; sources: Source[] } | string };
type Saved = { outcome: ScanOutcome | null; list: DatasetInfo[] | null; selected: string | null };
type Section = "raio-x" | "consultar";

/**
 * Datasets do ambiente numa visão só: a lista (customizados, de formulário e padrão do Fluig) e,
 * para o escolhido, o Raio-X (o que o código faz, dependências, riscos, explicação com IA) e a
 * consulta (campos, filtros e resultado). A varredura dos customizados roda ao abrir.
 */
export function DatasetsView({
  environmentId,
  initialDataset,
  onSelectedChange,
}: {
  environmentId: string;
  initialDataset?: string;
  /** Dataset escolhido (para guardar na URL). */
  onSelectedChange?: (datasetId: string | null) => void;
}) {
  const [scan, setScan] = useState<ScanOutcome | null>(null);
  const [list, setList] = useState<DatasetInfo[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [selected, setSelectedState] = useState<string | null>(initialDataset ?? null);
  // Link com ?ds= pode apontar para um dataset padrão ou de formulário: começa em "Todos" para ele aparecer.
  const [origin, setOrigin] = useState<Origin | "todos">(initialDataset ? "todos" : "customizado");
  const [risk, setRisk] = useState<Risk | null>(null);
  const [term, setTerm] = useState("");
  const [section, setSection] = useState<Section>("raio-x");
  const [details, setDetails] = useState<Record<string, Detail>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const restored = useRef(false);

  const setSelected = (id: string | null) => {
    setSelectedState(id);
    onSelectedChange?.(id);
  };

  async function refresh() {
    setLoading(true);
    const [s, l] = await Promise.all([scanDatasets(environmentId), listDatasets(environmentId)]);
    setScan(s);
    setDetails({});
    if (l.ok) {
      setList(l.items);
      setListError(null);
    } else setListError(l.error);
    setLoading(false);
  }

  // Volta o que já foi lido nesta aba do navegador; sem nada guardado, varre ao abrir.
  useEffect(() => {
    const t = setTimeout(() => {
      restored.current = true;
      const saved = loadDevtools<Saved>("raio-x", environmentId);
      if (saved?.outcome?.ok && saved.list) {
        setScan(saved.outcome);
        setList(saved.list);
        if (!initialDataset && saved.selected) setSelectedState(saved.selected);
        return;
      }
      void refresh();
    }, 0);
    return () => clearTimeout(t);
    // Só ao abrir (ou trocar de ambiente).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [environmentId]);

  useEffect(() => {
    if (!restored.current || !scan) return;
    saveDevtools("raio-x", environmentId, { outcome: scan, list, selected } satisfies Saved);
  }, [environmentId, scan, list, selected]);

  const items = useMemo(() => (scan?.ok ? scan.items : []), [scan]);
  // Leitura guardada antes desta versão pode não ter os artigos.
  const refs = useMemo(() => (scan?.ok ? (scan.refs ?? {}) : {}), [scan]);
  const entries = useMemo(() => {
    const byId = new Map<string, Entry>();
    for (const d of list ?? []) byId.set(d.id, { id: d.id, description: d.description, active: d.active, origin: originOf(d.type), item: null });
    for (const it of items) {
      const prev = byId.get(it.id);
      byId.set(it.id, { id: it.id, description: it.description ?? prev?.description ?? null, active: it.active, origin: "customizado", item: it });
    }
    return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
  }, [list, items]);
  const usedBy = useMemo(() => usedByMap(items), [items]);
  const known = useMemo(() => new Set(entries.map((e) => e.id.toLowerCase())), [entries]);

  const byOrigin = useMemo(() => (origin === "todos" ? entries : entries.filter((e) => e.origin === origin)), [entries, origin]);
  const shown = useMemo(() => {
    const test = risk ? RISKS.find((r) => r.id === risk)!.test : () => true;
    return filterDatasetList(byOrigin.filter(test), term, Number.MAX_SAFE_INTEGER);
  }, [byOrigin, risk, term]);
  const originCount = (o: Origin | "todos") => (o === "todos" ? entries.length : entries.filter((e) => e.origin === o).length);
  const riskCount = (r: (typeof RISKS)[number]) => byOrigin.filter(r.test).length;

  // Sem escolha (ou a escolhida sumiu do filtro de origem): o primeiro da lista.
  const current = entries.find((e) => e.id === selected) ?? null;
  useEffect(() => {
    if (current || shown.length === 0) return;
    const t = setTimeout(() => setSelected(shown[0].id), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, shown]);

  const replaceItem = (item: DatasetItem) => setScan((o) => (o?.ok ? { ...o, items: o.items.some((i) => i.id === item.id) ? o.items.map((i) => (i.id === item.id ? item : i)) : [...o.items, item] } : o));
  const patchDetail = (id: string, patch: Detail) => setDetails((d) => ({ ...d, [id]: { ...d[id], ...patch } }));
  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  }

  const firstLoad = loading && entries.length === 0;
  const hasRaioX = current?.origin === "customizado";
  const activeSection: Section = hasRaioX ? section : "consultar";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-surface px-4 py-3 shadow-sm">
        <ScanSearch className="size-4 text-accent" aria-hidden />
        <p className="min-w-56 flex-1 text-xs text-muted">
          Datasets do ambiente. Nos customizados, o <strong className="text-foreground">Raio-X</strong> lê o código (só leitura) e mostra o que cada um
          faz, do que depende e os riscos; em qualquer dataset, <strong className="text-foreground">Consultar</strong> traz os dados.
        </p>
        {scan?.ok && <span className="text-xs text-muted">{(scan.durationMs / 1000).toFixed(1)} s</span>}
        {items.length > 0 && <CopyButton text={inventoryMarkdown(shown.filter((e) => e.item).map((e) => e.item!))} label="Copiar inventário" />}
        <button type="button" onClick={() => void refresh()} disabled={loading} className={btn}>
          {loading ? <LoaderCircle className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden /> : <RefreshCw className="size-3.5" aria-hidden />}
          Atualizar
        </button>
      </div>

      {scan && !scan.ok && <p role="alert" className="rounded-xl bg-danger/10 px-4 py-3 text-sm text-danger">Raio-X: {scan.error}</p>}
      {listError && <p role="alert" className="rounded-xl bg-danger/10 px-4 py-3 text-sm text-danger">Lista de datasets: {listError}</p>}
      {scan?.ok && scan.notes.map((n) => <p key={n} className="rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning">{n}</p>)}

      {firstLoad ? (
        <div className="space-y-3" role="status" aria-label="Lendo os datasets do ambiente">
          <p className="text-sm text-muted">Lendo os datasets do ambiente e o código dos customizados…</p>
          <div className="grid gap-3 @4xl/main:grid-cols-[minmax(16rem,20rem)_1fr]">
            <Skeleton className="h-96 rounded-xl" />
            <Skeleton className="h-96 rounded-xl" />
          </div>
        </div>
      ) : entries.length > 0 ? (
        <div className={cn("grid gap-3 @4xl/main:grid-cols-[minmax(16rem,20rem)_1fr]", loading && "opacity-60 transition-opacity")}>
          {/* Lista */}
          <div className="space-y-2 self-start rounded-xl bg-surface p-3 shadow-sm">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
              <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Buscar dataset por nome ou descrição" aria-label="Buscar dataset" className={cn(field, "h-9 w-full pl-9")} />
            </div>
            <div className="flex flex-wrap gap-1" role="group" aria-label="Origem">
              {ORIGINS.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  aria-pressed={origin === o.id}
                  onClick={() => {
                    setOrigin(o.id);
                    setRisk(null);
                  }}
                  className={cn("rounded-md px-2 py-1 text-[11px] transition-colors", origin === o.id ? "bg-primary text-primary-foreground" : "bg-surface-2 text-muted hover:text-foreground")}
                >
                  {o.label} <span className="tabular-nums opacity-70">{originCount(o.id)}</span>
                </button>
              ))}
            </div>
            {(origin === "customizado" || origin === "todos") && items.length > 0 && (
              <div className="flex flex-wrap gap-1" role="group" aria-label="Filtros do Raio-X">
                {RISKS.map((r) => {
                  const n = riskCount(r);
                  return (
                    <button
                      key={r.id}
                      type="button"
                      aria-pressed={risk === r.id}
                      disabled={n === 0}
                      onClick={() => setRisk((v) => (v === r.id ? null : r.id))}
                      className={cn("rounded-full px-2 py-0.5 text-[11px] transition-colors disabled:opacity-40", risk === r.id ? "bg-accent text-white" : "bg-surface-2 text-muted hover:text-foreground")}
                    >
                      {r.label} <span className="tabular-nums">{n}</span>
                    </button>
                  );
                })}
              </div>
            )}
            <ul className="max-h-[34rem] space-y-0.5 overflow-y-auto pr-1" aria-label="Datasets">
              {shown.map((e) => {
                const high = e.item?.analysis?.alerts.filter((a) => a.level === "alto").length ?? 0;
                return (
                  <li key={e.id}>
                    <button
                      type="button"
                      onClick={() => setSelected(e.id)}
                      aria-current={selected === e.id}
                      className={cn("w-full rounded-lg px-3 py-1.5 text-left transition-colors", selected === e.id ? "bg-accent/15" : "hover:bg-surface-2")}
                    >
                      <span className="flex items-center gap-2">
                        <span className={cn("min-w-0 flex-1 truncate font-mono text-xs", !e.active && "text-muted line-through")}>{e.id}</span>
                        {high > 0 && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-danger/10 px-1.5 text-[10px] font-medium text-danger" title={`${high} alerta(s) alto(s)`}>
                            <AlertTriangle className="size-3" aria-hidden />
                            {high}
                          </span>
                        )}
                      </span>
                      {e.description && e.description !== e.id && <span className="block truncate text-[11px] text-muted">{e.description}</span>}
                    </button>
                  </li>
                );
              })}
              {shown.length === 0 && <li className="px-3 py-4 text-center text-xs text-muted">Nenhum dataset com esse filtro.</li>}
            </ul>
          </div>

          {/* Detalhe */}
          {current ? (
            <article className="min-w-0 space-y-4 rounded-xl bg-surface p-5 shadow-sm">
              <header className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-mono text-base font-semibold break-all">{current.id}</h3>
                  <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-muted">{ORIGIN_BADGE[current.origin]}</span>
                  {!current.active && <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-muted">inativo</span>}
                  {(current.item?.analysis?.synced || current.item?.offline) && <span className="rounded-full bg-accent/10 px-2 py-0.5 text-[11px] text-accent">sincronizado</span>}
                  {current.item?.mobileCache && <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-muted">cache no mobile</span>}
                  {current.item?.syncError && (
                    <span className="rounded-full bg-danger/10 px-2 py-0.5 text-[11px] text-danger" title={current.item.syncError}>
                      falha na sincronização
                    </span>
                  )}
                </div>
                {current.description && current.description !== current.id && <p className="text-sm text-muted">{current.description}</p>}
                {partnerOfDataset(current.id) && <p className="text-xs text-accent">{partnerNote(partnerOfDataset(current.id)!)}</p>}
                <div className="inline-flex rounded-lg bg-surface-2 p-0.5 text-xs" role="tablist" aria-label="Seção do dataset">
                  {(
                    [
                      { id: "raio-x", label: "Raio-X", icon: ScanSearch },
                      { id: "consultar", label: "Consultar", icon: Database },
                    ] as const
                  ).map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={activeSection === id}
                      disabled={id === "raio-x" && !hasRaioX}
                      title={id === "raio-x" && !hasRaioX ? "Só os datasets customizados têm código para o Raio-X." : undefined}
                      onClick={() => setSection(id)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors disabled:opacity-40",
                        activeSection === id ? "bg-surface text-foreground shadow-sm" : "text-muted hover:text-foreground",
                      )}
                    >
                      <Icon className="size-3.5" aria-hidden />
                      {label}
                    </button>
                  ))}
                </div>
              </header>

              {activeSection === "consultar" ? (
                <DatasetQueryPanel key={current.id} environmentId={environmentId} datasetId={current.id} />
              ) : current.item ? (
                <DatasetXray
                  key={current.id}
                  item={current.item}
                  refs={refs}
                  usedBy={usedBy.get(current.id) ?? []}
                  known={known}
                  detail={details[current.id] ?? {}}
                  busy={busy}
                  onSelect={(id) => {
                    const hit = entries.find((x) => x.id.toLowerCase() === id.toLowerCase());
                    if (hit) setSelected(hit.id);
                  }}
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
                <div className="space-y-2 rounded-lg bg-surface-2 px-3 py-3 text-sm text-muted">
                  <p>O código deste dataset não veio na varredura.</p>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() =>
                      run("reload", async () => {
                        const r = await loadDataset(environmentId, current.id);
                        if (r.ok) replaceItem(r.item);
                        else patchDetail(current.id, { explanation: r.error });
                      })
                    }
                    className={btn}
                  >
                    {busy === "reload" ? <LoaderCircle className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden /> : <RefreshCw className="size-3.5" aria-hidden />}
                    Carregar código
                  </button>
                  {typeof details[current.id]?.explanation === "string" && <p className="text-xs text-danger">{details[current.id].explanation as string}</p>}
                </div>
              )}
            </article>
          ) : (
            <p className="rounded-xl bg-surface p-6 text-center text-sm text-muted">Escolha um dataset na lista.</p>
          )}
        </div>
      ) : (
        !loading && !listError && <p className="rounded-xl bg-surface p-6 text-center text-sm text-muted">Nenhum dataset encontrado neste ambiente.</p>
      )}
    </div>
  );
}

function Chips({ title, values, onPick, known }: { title: string; values: string[]; onPick?: (v: string) => void; known?: Set<string> }) {
  if (values.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-muted">{title}</p>
      <div className="flex flex-wrap gap-1.5">
        {values.map((v) =>
          onPick && known?.has(v.toLowerCase()) ? (
            <button key={v} type="button" onClick={() => onPick(v)} className="rounded-full bg-accent/10 px-2.5 py-0.5 font-mono text-xs text-accent hover:underline">
              {v}
            </button>
          ) : (
            <span key={v} className="max-w-full truncate rounded-full bg-surface-2 px-2.5 py-0.5 font-mono text-xs" title={v}>
              {v}
            </span>
          ),
        )}
      </div>
    </div>
  );
}

/** Seção Raio-X de um dataset customizado: o que faz, explicação com IA, alertas, dependências, histórico e código. */
function DatasetXray({
  item,
  refs,
  usedBy,
  known,
  detail,
  busy,
  onSelect,
  onReload,
  onHistory,
  onExplain,
}: {
  item: DatasetItem;
  refs: Partial<Record<DatasetRefKey, ResolvedRef>>;
  usedBy: string[];
  known: Set<string>;
  detail: Detail;
  busy: string | null;
  onSelect: (id: string) => void;
  onReload: () => void;
  onHistory: () => void;
  onExplain: () => void;
}) {
  const a = item.analysis;
  const [codeOpen, setCodeOpen] = useState(false);
  const [focusLine, setFocusLine] = useState<number | null>(null);
  const alertLines = useMemo(() => new Set((a?.alerts ?? []).map((x) => x.line).filter((n): n is number => n !== null)), [a]);
  const explanation = typeof detail.explanation === "object" ? detail.explanation : null;
  const doc = datasetMarkdown(item, usedBy, explanation?.text ?? null, refs);
  const related = a ? refsForDataset(a, item).map((k) => refs[k]).filter((r): r is ResolvedRef => !!r) : [];
  const alertRef = (code: string) => (ALERT_REFS[code] ?? []).map((k) => refs[k]).find((r): r is ResolvedRef => !!r);

  useEffect(() => {
    if (focusLine === null) return;
    document.getElementById(`ds-line-${focusLine}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [focusLine]);

  const openLine = (n: number) => {
    setCodeOpen(true);
    setFocusLine(n);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onExplain} disabled={!item.code || busy !== null} className={btn}>
          {busy === "explain" ? <LoaderCircle className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden /> : <Sparkles className="size-3.5" aria-hidden />}
          {explanation ? "Explicar de novo" : "Explicar com IA"}
        </button>
        <CopyButton text={doc} label="Copiar documentação" />
        <button type="button" onClick={onHistory} disabled={busy !== null} className={btn}>
          {busy === "history" ? <LoaderCircle className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden /> : <History className="size-3.5" aria-hidden />}
          Histórico de versões
        </button>
        <button type="button" onClick={onReload} disabled={busy !== null} className={btn}>
          {busy === "reload" ? <LoaderCircle className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden /> : <RefreshCw className="size-3.5" aria-hidden />}
          Recarregar
        </button>
      </div>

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
              <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> Lendo o código e escrevendo a explicação (cerca de 30 s)…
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
                    openLine(Number(m[1]));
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
                        <button type="button" onClick={() => openLine(al.line!)} className="ml-1.5 font-mono text-xs text-accent hover:underline">
                          linha {al.line}
                        </button>
                      )}
                      {alertRef(al.code) && (
                        <a
                          href={alertRef(al.code)!.url}
                          target="_blank"
                          rel="noreferrer"
                          title={alertRef(al.code)!.title}
                          className="ml-2 inline-flex items-center gap-1 text-xs text-accent hover:underline"
                        >
                          <BookOpen className="size-3" aria-hidden />
                          artigo oficial
                        </a>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="grid gap-4 @2xl/main:grid-cols-2">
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
          {related.length > 0 && (
            // Recolhida por padrão: os alertas já trazem o link do artigo principal.
            <details className="group rounded-lg bg-surface-2/40">
              <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-xs font-medium [&::-webkit-details-marker]:hidden">
                <BookOpen className="size-3.5" aria-hidden />
                Documentação oficial relacionada
                <span className="rounded-full bg-surface-2 px-1.5 text-[11px] text-muted tabular-nums">{related.length}</span>
                <ChevronDown className="ml-auto size-3.5 text-muted transition-transform group-open:rotate-180" aria-hidden />
              </summary>
              <div className="space-y-1.5 px-3 pb-3">
                <ul className="space-y-1">
                  {related.map((r) => (
                    <li key={r.key}>
                      <a href={r.url} target="_blank" rel="noreferrer" className="text-sm text-accent hover:underline">
                        {r.title}
                      </a>
                    </li>
                  ))}
                </ul>
                <p className="text-[11px] text-muted">Escolhida pelo que o código usa e pelos alertas. A explicação com IA usa estes artigos como fonte.</p>
              </div>
            </details>
          )}
          {usedBy.length === 0 && (
            <p className="text-xs text-muted">Nenhum outro dataset customizado chama este. Formulários, processos e widgets também podem usá-lo; isso não aparece aqui.</p>
          )}
        </>
      )}

      {typeof detail.history === "string" && <p className="text-xs text-danger">{detail.history}</p>}
      {Array.isArray(detail.history) && (
        <section className="space-y-1.5">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted uppercase">
            <History className="size-3.5" aria-hidden /> Versões
          </p>
          {detail.history.length === 0 ? (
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
          )}
        </section>
      )}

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
    </div>
  );
}
