"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Code2, Database, LoaderCircle, Play, Plus, Trash2 } from "lucide-react";
import { Panel } from "@/components/ui/panel";
import { CopyButton } from "@/components/ui/copy-button";
import { cn } from "@/lib/utils";
import { datasetFields, runDataset, searchDatasets, type DatasetInfo, type DatasetOutcome } from "../actions";
import { CONSTRAINT_TYPES, datasetSnippet, toCsv } from "../dataset";
import { loadDevtools, saveDevtools } from "../persistence";
import { partnerNote, partnerOfDataset } from "@/modules/support/partners";

const field = "rounded-lg bg-surface px-3 py-2 text-sm ring-1 ring-border transition placeholder:text-muted focus:ring-2 focus:ring-accent focus:outline-none";
type Constraint = { field: string; initial: string; final: string; type: (typeof CONSTRAINT_TYPES)[number] };
type SavedDataset = {
  datasetId: string;
  available: { name: string; type: string | null }[];
  selected: string[];
  constraints: Constraint[];
  orderBy: string;
  limit: number;
  outcome: DatasetOutcome | null;
};

/** Testador de dataset: escolhe o dataset, marca campos, monta filtros e vê o resultado em tabela. */
export function DatasetView({ environmentId }: { environmentId: string }) {
  const [datasetId, setDatasetId] = useState("");
  const [suggestions, setSuggestions] = useState<DatasetInfo[]>([]);
  const [available, setAvailable] = useState<{ name: string; type: string | null }[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [constraints, setConstraints] = useState<Constraint[]>([]);
  const [orderBy, setOrderBy] = useState("");
  const [limit, setLimit] = useState(100);
  const [outcome, setOutcome] = useState<DatasetOutcome | null>(null);
  const [fieldsError, setFieldsError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [loadingFields, startFields] = useTransition();
  const restored = useRef(false);

  // Volta a última consulta deste ambiente nesta aba do navegador (ao trocar de aba ou de tela).
  // Lido depois da montagem (o servidor não tem sessionStorage), num callback para não encadear renders.
  useEffect(() => {
    const t = setTimeout(() => {
      restored.current = true;
      const saved = loadDevtools<SavedDataset>("dataset", environmentId);
      if (!saved) return;
      setDatasetId(saved.datasetId ?? "");
      setAvailable(saved.available ?? []);
      setSelected(saved.selected ?? []);
      setConstraints(saved.constraints ?? []);
      setOrderBy(saved.orderBy ?? "");
      setLimit(saved.limit ?? 100);
      setOutcome(saved.outcome ?? null);
    }, 0);
    return () => clearTimeout(t);
  }, [environmentId]);

  // Guarda a consulta e o resultado (roda depois da restauração, declarada antes).
  useEffect(() => {
    if (!restored.current || (!datasetId && !outcome)) return;
    saveDevtools("dataset", environmentId, { datasetId, available, selected, constraints, orderBy, limit, outcome } satisfies SavedDataset);
  }, [environmentId, datasetId, available, selected, constraints, orderBy, limit, outcome]);

  // Sugestões de dataset ao digitar (debounce).
  useEffect(() => {
    const term = datasetId.trim();
    if (term.length < 2) return;
    const t = setTimeout(() => {
      void searchDatasets(environmentId, term).then((r) => {
        if (r.ok) setSuggestions(r.items);
      });
    }, 300);
    return () => clearTimeout(t);
  }, [datasetId, environmentId]);

  function loadFields() {
    if (!datasetId.trim()) return;
    startFields(async () => {
      const r = await datasetFields(environmentId, datasetId.trim());
      if (r.ok) {
        setAvailable(r.fields);
        setFieldsError(null);
      } else {
        setAvailable([]);
        setFieldsError(r.error);
      }
    });
  }

  const query = useMemo(
    () => ({
      datasetId: datasetId.trim(),
      fields: selected,
      constraints: constraints.filter((c) => c.field.trim()).map((c) => ({ field: c.field.trim(), initial: c.initial, final: c.final || c.initial, type: c.type })),
      orderBy: orderBy.trim() || undefined,
      limit,
    }),
    [datasetId, selected, constraints, orderBy, limit],
  );

  function run() {
    if (!query.datasetId) return;
    start(async () => setOutcome(await runDataset({ environmentId, ...query })));
  }

  const toggle = (name: string) => setSelected((s) => (s.includes(name) ? s.filter((x) => x !== name) : [...s, name]));
  const result = outcome?.ok ? outcome.result : null;

  return (
    <div className="space-y-4">
      <section className="space-y-4 rounded-xl bg-surface p-5 shadow-sm">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run();
          }}
          className="space-y-4"
        >
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-64 flex-1 space-y-1">
              <label htmlFor="ds-id" className="block text-xs font-medium text-muted">Dataset</label>
              <input
                id="ds-id"
                list="ds-suggestions"
                value={datasetId}
                onChange={(e) => setDatasetId(e.target.value)}
                onBlur={loadFields}
                placeholder="Ex.: colleague, ds_meu_dataset…"
                className={cn(field, "w-full font-mono")}
              />
              {partnerOfDataset(datasetId) && (
                <p className="text-[11px] text-accent">{partnerNote(partnerOfDataset(datasetId)!)}</p>
              )}
              <datalist id="ds-suggestions">
                {suggestions.map((s) => (
                  <option key={s.id} value={s.id}>{s.description ?? ""}{s.type ? ` · ${s.type}` : ""}</option>
                ))}
              </datalist>
            </div>
            <div className="space-y-1">
              <label htmlFor="ds-order" className="block text-xs font-medium text-muted">Ordenar por</label>
              <input id="ds-order" value={orderBy} onChange={(e) => setOrderBy(e.target.value)} placeholder="campo_ASC" className={cn(field, "w-44 font-mono")} />
            </div>
            <div className="space-y-1">
              <label htmlFor="ds-limit" className="block text-xs font-medium text-muted">Limite</label>
              <input id="ds-limit" type="number" min={1} max={1000} value={limit} onChange={(e) => setLimit(Math.max(1, Math.min(1000, Number(e.target.value) || 1)))} className={cn(field, "w-24")} />
            </div>
            <button type="submit" disabled={pending || !query.datasetId} className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition active:scale-[0.98] hover:opacity-90 disabled:opacity-60">
              {pending ? <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : <Play className="size-4" aria-hidden />}
              Consultar
            </button>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <p className="text-xs font-medium text-muted">Campos retornados {selected.length === 0 && "(todos)"}</p>
              <button type="button" onClick={loadFields} disabled={!datasetId.trim() || loadingFields} className="text-xs text-accent hover:underline disabled:opacity-50">
                {loadingFields ? "Carregando…" : available.length ? "Recarregar campos" : "Carregar campos"}
              </button>
            </div>
            {fieldsError && <p className="text-xs text-muted">Estrutura indisponível: {fieldsError} Você ainda pode digitar os campos nos filtros.</p>}
            {available.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {available.map((f) => (
                  <button
                    key={f.name}
                    type="button"
                    aria-pressed={selected.includes(f.name)}
                    onClick={() => toggle(f.name)}
                    title={f.type ?? undefined}
                    className={cn("rounded-full px-2.5 py-1 font-mono text-xs transition-colors", selected.includes(f.name) ? "bg-primary text-primary-foreground" : "bg-surface-2 text-muted hover:text-foreground")}
                  >
                    {f.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-muted">Filtros (constraints)</p>
            {constraints.map((c, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <input
                  list="ds-field-names"
                  value={c.field}
                  onChange={(e) => setConstraints((cs) => cs.map((x, j) => (j === i ? { ...x, field: e.target.value } : x)))}
                  placeholder="campo"
                  aria-label={`Campo do filtro ${i + 1}`}
                  className={cn(field, "w-52 font-mono")}
                />
                <input value={c.initial} onChange={(e) => setConstraints((cs) => cs.map((x, j) => (j === i ? { ...x, initial: e.target.value } : x)))} placeholder="valor inicial" aria-label={`Valor inicial do filtro ${i + 1}`} className={cn(field, "w-40")} />
                <input value={c.final} onChange={(e) => setConstraints((cs) => cs.map((x, j) => (j === i ? { ...x, final: e.target.value } : x)))} placeholder="valor final (opcional)" aria-label={`Valor final do filtro ${i + 1}`} className={cn(field, "w-44")} />
                <select value={c.type} onChange={(e) => setConstraints((cs) => cs.map((x, j) => (j === i ? { ...x, type: e.target.value as Constraint["type"] } : x)))} aria-label={`Tipo do filtro ${i + 1}`} className={field}>
                  {CONSTRAINT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
                <button type="button" onClick={() => setConstraints((cs) => cs.filter((_, j) => j !== i))} aria-label={`Remover filtro ${i + 1}`} className="rounded-md p-2 text-muted hover:bg-surface-2 hover:text-danger">
                  <Trash2 className="size-4" aria-hidden />
                </button>
              </div>
            ))}
            <datalist id="ds-field-names">
              {available.map((f) => <option key={f.name} value={f.name} />)}
            </datalist>
            <button type="button" onClick={() => setConstraints((cs) => [...cs, { field: "", initial: "", final: "", type: "MUST" }])} className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-surface-2 px-3 text-xs font-medium text-foreground transition active:scale-[0.98] hover:bg-border/70 disabled:pointer-events-none disabled:opacity-50">
              <Plus className="size-3.5" aria-hidden />
              Adicionar filtro
            </button>
          </div>
        </form>
      </section>

      {outcome && !outcome.ok && (
        <p role="alert" className="rounded-xl bg-danger/10 px-4 py-3 text-sm text-danger">{outcome.error}</p>
      )}

      {result && outcome?.ok && (
        <Panel
          title={`Resultado: ${result.rows.length} linha(s)`}
          icon={Database}
          aside={
            <div className="flex items-center gap-1">
              <span className="mr-2 text-xs text-muted">{outcome.durationMs} ms</span>
              <CopyButton text={toCsv(result)} label="Copiar CSV" />
              <CopyButton text={JSON.stringify(result.rows, null, 2)} label="Copiar JSON" />
            </div>
          }
        >
          {result.rows.length === 0 ? (
            <p className="text-sm text-muted">
              Nenhuma linha. Confira os filtros. Um dataset customizado também pode devolver vazio quando o script falha: nesse caso, veja o server.log.
            </p>
          ) : (
            <div className="max-h-[28rem] overflow-auto rounded-lg bg-surface-2/40">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-surface">
                  <tr className="text-left text-muted">
                    {result.columns.map((c) => <th key={c} className="px-3 py-2 font-mono font-medium whitespace-nowrap">{c}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((row, i) => (
                    <tr key={i} className="odd:bg-surface/60">
                      {result.columns.map((c) => (
                        <td key={c} className={cn("max-w-72 truncate px-3 py-1.5", row[c] === null && "text-muted/60")} title={row[c] ?? ""}>{row[c] ?? "null"}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}

      {query.datasetId && (
        <Panel title="Código equivalente (DatasetFactory)" icon={Code2} aside={<CopyButton text={datasetSnippet(query)} />}>
          <pre className="overflow-x-auto rounded-lg bg-surface-2 p-3 font-mono text-xs leading-relaxed">{datasetSnippet(query)}</pre>
        </Panel>
      )}
    </div>
  );
}
