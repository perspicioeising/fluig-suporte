import "server-only";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Code2,
  Database,
  ExternalLink,
  FileText,
  LifeBuoy,
  Puzzle,
  type LucideIcon,
} from "lucide-react";
import { getPlatformRole } from "@/lib/platform";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { KNOWN_PATTERNS, KbParamsSchema, ORIGINS, ORIGIN_KEYS, kbHref, originOf, type KbParams, type Origin } from "./kb-params";
import { KbToolbar } from "./kb-toolbar";

/** Acesso: equipe da plataforma (private.platform_staff) e o e-mail que já tinha acesso. Os demais recebem 404. */
const ALLOWED_EMAILS = new Set(["b.hsantos@totvs.com.br"]);
const PAGE_SIZE = 50;

const ORIGIN_ICON: Record<Exclude<Origin, "todas">, { icon: LucideIcon; color: string }> = {
  tdn: { icon: BookOpen, color: "var(--chart-1)" },
  central: { icon: LifeBuoy, color: "var(--chart-2)" },
  api: { icon: Code2, color: "var(--chart-3)" },
  skills: { icon: Puzzle, color: "var(--chart-4)" },
  ajuda: { icon: CircleHelp, color: "var(--chart-5)" },
};

/** Nome que cabe no cartão (o completo fica no título). */
const CARD_LABEL: Record<Exclude<Origin, "todas">, string> = { tdn: "TDN", central: "Central", api: "api.fluig.com", skills: "Agent Skills", ajuda: "Ajuda" };

type RawSearchParams = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
const int = (n: number) => n.toLocaleString("pt-BR");

/** Aplica o filtro de origem numa consulta (`column` = url de kb_documents ou da relação). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function byOrigin<Q extends { ilike: any; not: any }>(q: Q, origem: Origin, column = "url"): Q {
  const o = ORIGINS[origem];
  if (o.pattern) return q.ilike(column, o.pattern);
  if (origem === "ajuda") {
    let out = q;
    for (const p of KNOWN_PATTERNS) out = out.not(column, "ilike", p);
    return out;
  }
  return q;
}

function OriginIcon({ origin, size = "md" }: { origin: Exclude<Origin, "todas">; size?: "sm" | "md" }) {
  const { icon: Icon, color } = ORIGIN_ICON[origin];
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

export async function KbViewer({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  await connection();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const email = auth.user?.email?.toLowerCase() ?? "";
  if (!ALLOWED_EMAILS.has(email) && !(await getPlatformRole())) notFound();

  const raw = await searchParams;
  const params = KbParamsSchema.parse({ q: first(raw.q), origem: first(raw.origem), ordem: first(raw.ordem), pagina: first(raw.pagina), doc: first(raw.doc) });
  return params.doc ? <DocumentView supabase={supabase} params={params} /> : <DocumentList supabase={supabase} params={params} />;
}

type Client = Awaited<ReturnType<typeof createClient>>;

async function DocumentList({ supabase, params }: { supabase: Client; params: KbParams }) {
  const from = (params.pagina - 1) * PAGE_SIZE;
  const term = params.q?.replace(/[%_,()*\\]/g, " ").trim();

  let list = supabase
    .from("kb_documents")
    .select("id, url, title, fetched_at, kb_chunks(count)", { count: "exact" })
    .order(params.ordem === "recentes" ? "fetched_at" : "title", { ascending: params.ordem !== "recentes" })
    .range(from, from + PAGE_SIZE - 1);
  list = byOrigin(list, params.origem);
  if (term) list = list.or(`title.ilike.%${term}%,url.ilike.%${term}%`);

  const docsFor = (o: Origin) => byOrigin(supabase.from("kb_documents").select("id", { count: "exact", head: true }), o);
  const chunksFor = (o: Origin) => byOrigin(supabase.from("kb_chunks").select("id, kb_documents!inner(url)", { count: "exact", head: true }), o, "kb_documents.url");
  const keys = ORIGIN_KEYS.filter((k): k is Exclude<Origin, "todas"> => k !== "todas");
  const [{ data, count, error }, chunkTotal, latest, ...rest] = await Promise.all([
    list,
    supabase.from("kb_chunks").select("id", { count: "exact", head: true }),
    supabase.from("kb_documents").select("fetched_at").order("fetched_at", { ascending: false }).limit(1).maybeSingle(),
    docsFor("todas"),
    ...keys.map((k) => docsFor(k)),
    ...keys.map((k) => chunksFor(k)),
  ]);
  const totalDocs = rest[0].count ?? 0;
  const docCount = Object.fromEntries(keys.map((k, i) => [k, rest[1 + i].count ?? 0])) as Record<Exclude<Origin, "todas">, number>;
  const chunkCount = Object.fromEntries(keys.map((k, i) => [k, rest[1 + keys.length + i].count ?? 0])) as Record<Exclude<Origin, "todas">, number>;
  const counts: Record<Origin, number> = { todas: totalDocs, ...docCount };

  const rows = (data ?? []) as { id: string; url: string; title: string | null; fetched_at: string; kb_chunks: { count: number }[] }[];
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const chunks = chunkTotal.count ?? 0;
  const lastImport = (latest.data as { fetched_at?: string } | null)?.fetched_at ?? null;

  return (
    <div className="space-y-5">
      <div>
        <p className="text-[11px] font-semibold tracking-wide text-muted uppercase">Equipe da plataforma</p>
        <h1 className="text-2xl font-semibold tracking-tight">Base de conhecimento</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          A documentação oficial importada que o assistente e o LYNN usam para responder. Abra um documento para ver os trechos que
          entram na busca.
        </p>
      </div>

      {/* Métricas */}
      <div className="grid gap-3 @5xl/main:grid-cols-[2fr_1fr]">
        <div className="grid gap-3 @md/main:grid-cols-2 @6xl/main:grid-cols-5">
          {keys.map((k) => (
            <Link key={k} href={kbHref(params, { origem: k })} className="rounded-xl bg-surface p-4 shadow-sm ring-1 ring-transparent transition hover:ring-border" title={`Ver só ${ORIGINS[k].label}`}>
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-sm text-muted" title={ORIGINS[k].label}>{CARD_LABEL[k]}</p>
                <OriginIcon origin={k} size="sm" />
              </div>
              <p className="mt-1.5 text-[28px] font-semibold leading-none tracking-tight tabular-nums">{int(docCount[k])}</p>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                <span className="block h-full rounded-full" style={{ width: `${totalDocs ? (docCount[k] / totalDocs) * 100 : 0}%`, background: ORIGIN_ICON[k].color }} />
              </div>
              <p className="mt-2 text-xs text-muted tabular-nums">{int(chunkCount[k])} trechos</p>
            </Link>
          ))}
        </div>
        <div className="rounded-xl bg-surface p-4 shadow-sm">
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <Database className="size-4 text-accent" aria-hidden /> Toda a base
          </p>
          <dl className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <dt className="text-xs text-muted">Documentos</dt>
              <dd className="text-xl font-semibold tabular-nums">{int(totalDocs)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Trechos</dt>
              <dd className="text-xl font-semibold tabular-nums">{int(chunks)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Trechos por documento</dt>
              <dd className="text-xl font-semibold tabular-nums">{totalDocs ? (chunks / totalDocs).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : "—"}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Última importação</dt>
              <dd className="text-sm font-medium tabular-nums">{lastImport ? when(lastImport) : "—"}</dd>
            </div>
          </dl>
        </div>
      </div>

      {/* Lista */}
      <section className="space-y-3 rounded-xl bg-surface p-4 shadow-sm">
        <nav className="-mx-1 flex flex-wrap gap-1 border-b border-border/60 pb-2" aria-label="Origem dos documentos">
          {ORIGIN_KEYS.map((k) => {
            const active = params.origem === k;
            return (
              <Link
                key={k}
                href={kbHref(params, { origem: k })}
                scroll={false}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm transition-colors",
                  active ? "bg-surface-2 font-medium text-foreground" : "text-muted hover:bg-surface-2/60 hover:text-foreground",
                )}
              >
                {ORIGINS[k].short}
                <span className={cn("rounded-full px-1.5 text-[11px] tabular-nums", active ? "bg-primary text-primary-foreground" : "bg-surface-2 text-muted")}>{int(counts[k])}</span>
              </Link>
            );
          })}
        </nav>

        <KbToolbar key={`${params.q ?? ""}|${params.origem}`} params={params} />

        {error && <p role="alert" className="rounded-lg bg-danger/10 p-3 text-sm text-danger">Falha ao consultar: {error.message}</p>}

        {rows.length === 0 ? (
          <div className="py-10 text-center">
            <FileText className="mx-auto size-6 text-muted" aria-hidden />
            <p className="mt-2 font-medium">Nenhum documento encontrado</p>
            <p className="mt-1 text-sm text-muted">Ajuste a busca ou escolha outra origem.</p>
          </div>
        ) : (
          <ul className="space-y-1.5">
            {rows.map((d) => {
              const origin = originOf(d.url);
              const n = d.kb_chunks?.[0]?.count ?? 0;
              return (
                <li key={d.id}>
                  <Link href={kbHref(params, { doc: d.id, pagina: params.pagina })} className="group flex items-center gap-3 rounded-xl px-3 py-2.5 ring-1 ring-border/50 transition-colors hover:ring-border">
                    <OriginIcon origin={origin} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{d.title || "(sem título)"}</span>
                      <span className="block truncate font-mono text-[11px] text-muted">{d.url}</span>
                    </span>
                    <span className="hidden shrink-0 rounded-md bg-surface-2 px-1.5 py-0.5 text-[11px] text-muted @2xl/main:inline">{ORIGINS[origin].short}</span>
                    <span className={cn("w-20 shrink-0 text-right text-xs tabular-nums", n === 0 ? "font-medium text-warning" : "text-muted")} title={n === 0 ? "Sem trechos: não entra na busca" : undefined}>
                      {n} trecho{n === 1 ? "" : "s"}
                    </span>
                    <span className="hidden w-28 shrink-0 text-right text-xs text-muted tabular-nums @3xl/main:block">{when(d.fetched_at)}</span>
                    <ChevronRight className="size-4 shrink-0 text-muted transition group-hover:translate-x-0.5" aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}

        {pages > 1 && (
          <nav aria-label="Páginas" className="flex items-center justify-between pt-1 text-sm">
            <span className="text-muted tabular-nums">
              Página {params.pagina} de {pages} · {int(total)} documentos
            </span>
            <span className="flex gap-2">
              {params.pagina > 1 && (
                <Link href={kbHref(params, { pagina: params.pagina - 1 })} className="inline-flex items-center gap-1 rounded-lg bg-surface-2 px-3 py-1.5 hover:bg-border/70">
                  <ChevronLeft className="size-4" aria-hidden /> Anterior
                </Link>
              )}
              {params.pagina < pages && (
                <Link href={kbHref(params, { pagina: params.pagina + 1 })} className="inline-flex items-center gap-1 rounded-lg bg-surface-2 px-3 py-1.5 hover:bg-border/70">
                  Próxima <ChevronRight className="size-4" aria-hidden />
                </Link>
              )}
            </span>
          </nav>
        )}
      </section>
    </div>
  );
}

function Tile({ label, children, title }: { label: string; children: React.ReactNode; title?: string }) {
  return (
    <div className="min-w-0 rounded-lg bg-surface-2/60 px-3 py-2.5" title={title}>
      <p className="text-[11px] tracking-wide text-muted uppercase">{label}</p>
      <div className="mt-0.5 truncate text-sm font-medium tabular-nums">{children}</div>
    </div>
  );
}

async function DocumentView({ supabase, params }: { supabase: Client; params: KbParams }) {
  const [{ data: doc }, { data: chunks }] = await Promise.all([
    supabase.from("kb_documents").select("id, url, title, content_hash, fetched_at, catalog_sources(slug, name)").eq("id", params.doc!).maybeSingle(),
    supabase.from("kb_chunks").select("id, chunk_index, content, metadata, catalog_entry_id").eq("document_id", params.doc!).order("chunk_index"),
  ]);
  const back = kbHref(params, { doc: undefined, pagina: params.pagina });
  if (!doc) {
    return (
      <div className="space-y-3">
        <Link href={back} className="inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden /> Voltar à lista
        </Link>
        <p className="rounded-xl bg-surface p-5 text-sm text-muted shadow-sm">Documento não encontrado.</p>
      </div>
    );
  }
  const source = (Array.isArray(doc.catalog_sources) ? doc.catalog_sources[0] : doc.catalog_sources) as { slug: string; name: string } | null;
  const list = (chunks ?? []) as { id: string; chunk_index: number; content: string; metadata: Record<string, unknown> | null; catalog_entry_id: string | null }[];
  const chars = list.reduce((n, c) => n + c.content.length, 0);
  const origin = originOf(doc.url);

  return (
    <div className="space-y-5">
      <Link href={back} className="inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Voltar à lista
      </Link>

      <header className="rounded-xl bg-surface p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <OriginIcon origin={origin} />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold tracking-wide text-muted uppercase">{ORIGINS[origin].label}</p>
              <h1 className="text-xl font-semibold tracking-tight">{doc.title || "(sem título)"}</h1>
              <p className="mt-0.5 truncate font-mono text-xs text-muted" title={doc.url}>{doc.url}</p>
            </div>
          </div>
          <a
            href={doc.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-surface-2 px-3.5 text-sm font-medium transition active:scale-[0.98] hover:bg-border/70"
          >
            <ExternalLink className="size-4" aria-hidden />
            Abrir original
          </a>
        </div>
        <div className="mt-4 grid gap-2 @xl/main:grid-cols-2 @4xl/main:grid-cols-4">
          <Tile label="Fonte" title={source?.name ?? undefined}>
            <span className="font-mono text-xs">{source?.slug ?? "—"}</span>
          </Tile>
          <Tile label="Trechos">{int(list.length)}</Tile>
          <Tile label="Caracteres">{int(chars)}</Tile>
          <Tile label="Importado em">{when(doc.fetched_at as string)}</Tile>
        </div>
      </header>

      <section className="space-y-3 rounded-xl bg-surface p-4 shadow-sm">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <FileText className="size-4 text-accent" aria-hidden /> Trechos que entram na busca
          <span className="rounded-full bg-surface-2 px-1.5 text-[11px] font-normal tabular-nums text-muted">{list.length}</span>
        </h2>
        {list.length === 0 ? (
          <p className="rounded-lg bg-warning/10 p-3 text-sm text-warning">Documento sem trechos: ele não entra na busca do assistente. Reimporte a fonte.</p>
        ) : (
          <ol className="space-y-2">
            {list.map((c) => {
              const meta = c.metadata ?? {};
              const heading = Array.isArray(meta.heading_path) ? (meta.heading_path as string[]).join(" › ") : null;
              return (
                <li key={c.id} className="rounded-xl ring-1 ring-border/50">
                  <div className="flex flex-wrap items-center gap-2 border-b border-border/50 px-3.5 py-2 text-[11px] text-muted">
                    <span className="rounded-md bg-surface-2 px-1.5 py-0.5 font-mono font-medium text-foreground">#{c.chunk_index}</span>
                    {heading && <span className="min-w-0 truncate font-medium text-foreground/80">{heading}</span>}
                    {typeof meta.kind === "string" && <span className="rounded-md bg-surface-2 px-1.5 py-0.5">{meta.kind}</span>}
                    <span className="ml-auto tabular-nums">{int(c.content.length)} caracteres</span>
                    {c.catalog_entry_id && (
                      <Link href={`/catalogo/${c.catalog_entry_id}`} className="text-accent hover:underline">
                        entrada do catálogo
                      </Link>
                    )}
                  </div>
                  <pre className="max-h-96 overflow-auto px-3.5 py-3 font-sans text-sm leading-relaxed whitespace-pre-wrap">{c.content}</pre>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
