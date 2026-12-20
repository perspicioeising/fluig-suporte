import { Suspense } from "react";
import { ArrowDownToLine, ArrowUpFromLine, Code2, ExternalLink, FileText, History, Info, type LucideIcon } from "lucide-react";
import { Panel } from "@/components/ui/panel";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { CatalogBackLink } from "@/modules/catalog/components/catalog-back-link";
import { Skeleton } from "@/components/ui/skeleton";
import { CopyButton } from "@/components/ui/copy-button";
import { parseExamples } from "@/modules/catalog/queries";
import { KindBadge, MethodBadge } from "@/modules/catalog/components/kind-badge";
import { EntryTabs } from "@/modules/catalog/components/entry-tabs";
import { TranslatedText } from "@/modules/catalog/components/translated-text";
import type { CatalogEntry, CatalogParameter } from "@/modules/catalog/types";
import { getBuilderEntry } from "@/modules/builder/queries";
import { listEnvironments } from "@/modules/environments/queries";

export const metadata: Metadata = { title: "Detalhe da API" };

export default function EntryPage({ params }: PageProps<"/catalogo/[id]">) {
  return (
    <section className="space-y-6">
      <CatalogBackLink />
      <Suspense
        fallback={
          <div className="space-y-4">
            <Skeleton className="h-28 rounded-xl" />
            <Skeleton className="h-64 rounded-xl" />
          </div>
        }
      >
        <EntryDetail params={params} />
      </Suspense>
    </section>
  );
}

/** Caminho que de fato se chama: o REST antigo precisa do prefixo /api/public. */
function callablePath(entry: CatalogEntry): string | null {
  if (!entry.path) return null;
  if (entry.kind === "rest_old") return entry.path.startsWith("/api/public") ? entry.path : `/api/public${entry.path}`;
  return entry.path;
}

async function EntryDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // getBuilderEntry valida o UUID e reúne entrada + parâmetros + dados de SOAP/SDK para a aba de código.
  const [builderEntry, environments] = await Promise.all([getBuilderEntry(id), listEnvironments()]);
  if (!builderEntry) notFound();

  const { entry, parameters } = builderEntry;
  const examples = parseExamples(entry.examples);
  const inputs = parameters.filter((p) => p.direction === "input");
  const outputs = parameters.filter((p) => p.direction === "output");
  const isRest = entry.kind === "rest_new" || entry.kind === "rest_old";
  const path = callablePath(entry);
  const required = inputs.filter((p) => p.is_required).length;

  return (
    <article className="space-y-5">
      <header className="space-y-4 rounded-xl bg-surface p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <KindBadge kind={entry.kind} />
          {entry.tags?.[0] && <span className="rounded-md bg-surface-2 px-2 py-0.5 text-xs text-muted">{entry.tags[0]}</span>}
          {entry.is_deprecated && <span className="rounded-md bg-danger/12 px-2 py-0.5 text-xs font-medium text-danger">Depreciado</span>}
          <a
            href={entry.source_url}
            target="_blank"
            rel="noopener noreferrer"
            className="ml-auto inline-flex items-center gap-1 text-xs text-accent hover:underline"
          >
            Documentação oficial
            <ExternalLink className="size-3" aria-hidden />
          </a>
        </div>

        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight break-all">{entry.name}</h1>
          {entry.summary && <TranslatedText original={entry.summary} translated={entry.summary_pt} className="max-w-3xl text-sm text-muted" />}
        </div>

        {path && (
          <div className="flex items-center gap-3 rounded-lg bg-surface-2 px-3 py-2">
            {isRest && <MethodBadge method={entry.http_method} />}
            <code className="min-w-0 flex-1 truncate font-mono text-sm" title={path}>
              {path}
            </code>
            <CopyButton text={path} label="Copiar caminho" iconOnly />
          </div>
        )}

        {isRest && (
          <p className="flex items-start gap-1.5 text-xs text-muted">
            <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            {required > 0 ? `${required} parâmetro(s) obrigatório(s). ` : "Sem parâmetros obrigatórios. "}
            A API pública do Fluig usa OAuth 1.0a.
            {entry.kind === "rest_old" && " No REST antigo o caminho leva o prefixo /api/public."}
          </p>
        )}
      </header>

      <EntryTabs builderEntry={builderEntry} environments={environments}>
        <div className="space-y-4">
          {entry.description && entry.description !== entry.summary && !entry.tags?.includes(entry.description) && entry.description.length > 20 && (
            <Block title="Descrição">
              <TranslatedText original={entry.description} translated={entry.description_pt} className="whitespace-pre-line text-sm leading-relaxed text-muted" />
            </Block>
          )}

          <ParametersBlock title="Entrada" items={inputs} groupByLocation />
          <ParametersBlock title="Saída" items={outputs} />

          {examples.length > 0 && (
            <Block title="Exemplos da documentação">
              <div className="space-y-4">
                {examples.map((example, index) => (
                  <figure key={index} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <figcaption className="text-xs text-muted">{[example.title, example.language].filter(Boolean).join(" · ") || "Exemplo"}</figcaption>
                      <CopyButton text={example.code} />
                    </div>
                    <pre className="overflow-x-auto rounded-lg bg-surface-2 p-3 font-mono text-xs leading-relaxed">
                      <code>{example.code}</code>
                    </pre>
                  </figure>
                ))}
              </div>
            </Block>
          )}

          {(entry.min_version || entry.max_version || entry.compatibility_notes) && (
            <Block title="Compatibilidade">
              <dl className="flex flex-wrap gap-x-8 gap-y-1 text-sm">
                {entry.min_version && <Row label="A partir de" value={entry.min_version} />}
                {entry.max_version && <Row label="Até" value={entry.max_version} />}
              </dl>
              {entry.compatibility_notes && <p className="whitespace-pre-line text-sm text-muted">{entry.compatibility_notes}</p>}
            </Block>
          )}

          {!entry.description && inputs.length === 0 && outputs.length === 0 && examples.length === 0 && (
            <p className="rounded-xl bg-surface p-5 text-sm text-muted shadow-sm">
              A documentação oficial não traz descrição nem parâmetros para esta entrada. Use a aba <strong>Código</strong> para
              gerar um exemplo e confira a <strong>documentação oficial</strong>.
            </p>
          )}
        </div>
      </EntryTabs>
    </article>
  );
}

/** Ícone de cada bloco do detalhe (mesmo cartão `Panel` da Análise e do Monitoramento). */
const BLOCK_ICON: Record<string, LucideIcon> = {
  Descrição: FileText,
  Entrada: ArrowDownToLine,
  Saída: ArrowUpFromLine,
  "Exemplos da documentação": Code2,
  Compatibilidade: History,
};

function Block({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Panel title={title} icon={BLOCK_ICON[title] ?? FileText} aside={aside}>
      {children}
    </Panel>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-2">
      <dt className="text-muted">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

const LOCATION_LABELS: Record<string, string> = {
  path: "No caminho",
  query: "Na query string",
  header: "No cabeçalho",
  body: "No corpo",
  argument: "Argumentos",
  soap_part: "Partes SOAP",
  return: "Retorno",
};
const LOCATION_ORDER = ["path", "query", "header", "body", "argument", "soap_part", "return"];

function ParametersBlock({ title, items, groupByLocation = false }: { title: string; items: CatalogParameter[]; groupByLocation?: boolean }) {
  if (items.length === 0) return null;
  const sorted = [...items].sort((a, b) => Number(b.is_required) - Number(a.is_required) || a.position - b.position);
  const groups = groupByLocation
    ? LOCATION_ORDER.concat([...new Set(items.map((i) => i.location))].filter((l) => !LOCATION_ORDER.includes(l)))
        .map((loc) => ({ loc, list: sorted.filter((p) => p.location === loc) }))
        .filter((g) => g.list.length > 0)
    : [{ loc: "", list: sorted }];

  return (
    <Block title={title} aside={<span className="text-xs text-muted">{items.length} parâmetro(s)</span>}>
      <div className="space-y-4">
        {groups.map((g) => (
          <div key={g.loc || "all"} className="space-y-1">
            {groupByLocation && groups.length > 1 && <h3 className="text-xs font-medium text-muted">{LOCATION_LABELS[g.loc] ?? g.loc}</h3>}
            <ul className="space-y-0.5">
              {g.list.map((p) => (
                <li key={p.id} className="grid gap-x-4 gap-y-0.5 rounded-lg px-3 py-2 odd:bg-surface-2/50 @2xl/main:grid-cols-[minmax(10rem,16rem)_minmax(0,1fr)]">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <code className="truncate font-mono text-xs font-semibold">{p.name}</code>
                    {p.is_required && <span className="text-[11px] font-medium text-danger">obrigatório</span>}
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    {p.data_type && <p className="font-mono text-[11px] break-all text-muted">{p.data_type}</p>}
                    {p.description && <TranslatedText original={p.description} translated={p.description_pt} className="text-sm" />}
                    {!p.description && !p.data_type && <p className="text-xs text-muted">Sem descrição na documentação.</p>}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Block>
  );
}
