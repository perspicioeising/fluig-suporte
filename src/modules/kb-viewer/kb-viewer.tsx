import "server-only";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPlatformRole } from "@/lib/platform";
import { connection } from "next/server";
import * as z from "zod";
import { ArrowLeft, ChevronLeft, ChevronRight, ExternalLink, Search } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

/** Tela restrita: qualquer outro usuário recebe 404, como se a rota não existisse. */
const ALLOWED_EMAILS = new Set(["b.hsantos@totvs.com.br"]);
const PAGE_SIZE = 50;
const BASE = "/interno/base-conhecimento";

const ORIGINS = {
  todas: { label: "Todas", pattern: null },
  central: { label: "Central de Atendimento", pattern: "%centraldeatendimento.totvs.com%" },
  tdn: { label: "TDN", pattern: "%tdn.totvs.com%" },
  api: { label: "api.fluig.com", pattern: "%api.fluig.com%" },
  skills: { label: "Agent Skills", pattern: "%github.com%" },
  ajuda: { label: "Ajuda do Hubble", pattern: null },
} as const;
type Origin = keyof typeof ORIGINS;
const KNOWN_PATTERNS = Object.values(ORIGINS).flatMap((o) => (o.pattern ? [o.pattern] : []));

/** Entrada da URL é não confiável: valores inválidos voltam ao padrão. */
const Schema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  origem: z.enum(Object.keys(ORIGINS) as [Origin, ...Origin[]]).catch("todas"),
  pagina: z.coerce.number().int().min(1).max(1000).catch(1),
  doc: z.uuid().optional().catch(undefined),
});
type Params = z.infer<typeof Schema>;

type RawSearchParams = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

function href(p: Partial<Params>): string {
  const sp = new URLSearchParams();
  if (p.q) sp.set("q", p.q);
  if (p.origem && p.origem !== "todas") sp.set("origem", p.origem);
  if (p.pagina && p.pagina > 1) sp.set("pagina", String(p.pagina));
  if (p.doc) sp.set("doc", p.doc);
  const s = sp.toString();
  return s ? `${BASE}?${s}` : BASE;
}

function originOf(url: string): Origin {
  if (url.includes("centraldeatendimento.totvs.com")) return "central";
  if (url.includes("tdn.totvs.com")) return "tdn";
  if (url.includes("api.fluig.com")) return "api";
  if (url.includes("github.com")) return "skills";
  return "ajuda";
}

const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Aplica o filtro de origem numa consulta de kb_documents. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function byOrigin<Q extends { ilike: any; not: any }>(q: Q, origem: Origin): Q {
  const o = ORIGINS[origem];
  if (o.pattern) return q.ilike("url", o.pattern);
  if (origem === "ajuda") {
    let out = q;
    for (const p of KNOWN_PATTERNS) out = out.not("url", "ilike", p);
    return out;
  }
  return q;
}

export async function KbViewer({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  await connection();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const email = auth.user?.email?.toLowerCase() ?? "";
  if (!ALLOWED_EMAILS.has(email) && !(await getPlatformRole())) notFound();

  const raw = await searchParams;
  const params = Schema.parse({ q: first(raw.q), origem: first(raw.origem), pagina: first(raw.pagina), doc: first(raw.doc) });
  return params.doc ? <DocumentView supabase={supabase} params={params} /> : <DocumentList supabase={supabase} params={params} />;
}

type Client = Awaited<ReturnType<typeof createClient>>;

async function DocumentList({ supabase, params }: { supabase: Client; params: Params }) {
  const from = (params.pagina - 1) * PAGE_SIZE;
  const term = params.q?.replace(/[%_,()]/g, " ").trim();

  let list = supabase
    .from("kb_documents")
    .select("id, url, title, fetched_at, kb_chunks(count)", { count: "exact" })
    .order("title", { ascending: true })
    .range(from, from + PAGE_SIZE - 1);
  list = byOrigin(list, params.origem);
  if (term) list = list.or(`title.ilike.%${term}%,url.ilike.%${term}%`);

  const countFor = (o: Origin) => byOrigin(supabase.from("kb_documents").select("id", { count: "exact", head: true }), o);
  const keys = Object.keys(ORIGINS) as Origin[];
  const [{ data, count, error }, chunkTotal, ...originCounts] = await Promise.all([
    list,
    supabase.from("kb_chunks").select("id", { count: "exact", head: true }),
    ...keys.map((k) => countFor(k)),
  ]);
  const counts = Object.fromEntries(keys.map((k, i) => [k, originCounts[i].count ?? 0])) as Record<Origin, number>;

  const rows = (data ?? []) as { id: string; url: string; title: string | null; fetched_at: string; kb_chunks: { count: number }[] }[];
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Base de conhecimento</h1>
          <p className="text-sm text-muted tabular-nums">
            {counts.todas.toLocaleString("pt-BR")} documentos · {(chunkTotal.count ?? 0).toLocaleString("pt-BR")} trechos
          </p>
        </div>
      </header>

      <form action={BASE} method="get" className="relative">
        {params.origem !== "todas" && <input type="hidden" name="origem" value={params.origem} />}
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <input
          name="q"
          type="search"
          defaultValue={params.q ?? ""}
          maxLength={100}
          placeholder="Buscar por título ou URL (Enter)"
          aria-label="Buscar documento"
          className="h-10 w-full rounded-xl bg-surface pr-4 pl-10 text-sm shadow-sm ring-1 ring-border/60 placeholder:text-muted focus:ring-2 focus:ring-accent focus:outline-none"
        />
      </form>

      <nav aria-label="Origem" className="flex flex-wrap gap-1">
        {keys.map((k) => (
          <Link
            key={k}
            href={href({ q: params.q, origem: k })}
            aria-current={params.origem === k ? "true" : undefined}
            className={cn(
              "rounded-full px-3 py-1 text-xs transition-colors",
              params.origem === k ? "bg-primary text-primary-foreground" : "text-muted hover:bg-surface-2 hover:text-foreground",
            )}
          >
            {ORIGINS[k].label} <span className="tabular-nums opacity-70">{counts[k]}</span>
          </Link>
        ))}
      </nav>

      {error && <p role="alert" className="rounded-lg bg-danger/10 p-3 text-sm text-danger">Falha ao consultar: {error.message}</p>}

      <div className="overflow-hidden rounded-xl bg-surface shadow-sm">
        <ul className="divide-y divide-border/50">
          {rows.map((d) => (
            <li key={d.id}>
              <Link href={href({ ...params, doc: d.id })} className="flex items-center gap-4 px-5 py-3 transition-colors hover:bg-surface-2/60">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{d.title || "(sem título)"}</span>
                  <span className="block truncate font-mono text-[11px] text-muted">{d.url}</span>
                </span>
                <span className="hidden shrink-0 text-xs text-muted @2xl/main:block">{ORIGINS[originOf(d.url)].label}</span>
                <span className="w-20 shrink-0 text-right text-xs text-muted tabular-nums">{d.kb_chunks?.[0]?.count ?? 0} trechos</span>
                <span className="hidden w-32 shrink-0 text-right text-xs text-muted @3xl/main:block">{when(d.fetched_at)}</span>
              </Link>
            </li>
          ))}
          {rows.length === 0 && <li className="px-5 py-10 text-center text-sm text-muted">Nenhum documento encontrado.</li>}
        </ul>
      </div>

      {pages > 1 && (
        <nav aria-label="Páginas" className="flex items-center justify-between text-sm">
          <span className="text-muted tabular-nums">
            Página {params.pagina} de {pages} · {total.toLocaleString("pt-BR")} documentos
          </span>
          <span className="flex gap-1">
            {params.pagina > 1 && (
              <Link href={href({ ...params, pagina: params.pagina - 1 })} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-muted hover:bg-surface-2 hover:text-foreground">
                <ChevronLeft className="size-4" aria-hidden /> Anterior
              </Link>
            )}
            {params.pagina < pages && (
              <Link href={href({ ...params, pagina: params.pagina + 1 })} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-muted hover:bg-surface-2 hover:text-foreground">
                Próxima <ChevronRight className="size-4" aria-hidden />
              </Link>
            )}
          </span>
        </nav>
      )}
    </div>
  );
}

async function DocumentView({ supabase, params }: { supabase: Client; params: Params }) {
  const [{ data: doc }, { data: chunks }] = await Promise.all([
    supabase.from("kb_documents").select("id, url, title, content_hash, fetched_at, catalog_sources(slug, name)").eq("id", params.doc!).maybeSingle(),
    supabase.from("kb_chunks").select("id, chunk_index, content, metadata, catalog_entry_id").eq("document_id", params.doc!).order("chunk_index"),
  ]);
  const back = href({ ...params, doc: undefined });
  if (!doc) {
    return (
      <div className="space-y-3">
        <Link href={back} className="inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden /> Voltar
        </Link>
        <p className="text-sm text-muted">Documento não encontrado.</p>
      </div>
    );
  }
  const source = (Array.isArray(doc.catalog_sources) ? doc.catalog_sources[0] : doc.catalog_sources) as { slug: string; name: string } | null;
  const list = (chunks ?? []) as { id: string; chunk_index: number; content: string; metadata: Record<string, unknown> | null; catalog_entry_id: string | null }[];
  const chars = list.reduce((n, c) => n + c.content.length, 0);

  return (
    <div className="space-y-4">
      <Link href={back} className="inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Voltar à lista
      </Link>

      <header className="space-y-2 rounded-xl bg-surface p-5 shadow-sm">
        <h1 className="text-lg font-semibold tracking-tight">{doc.title || "(sem título)"}</h1>
        <a href={doc.url} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1 font-mono text-xs break-all text-accent hover:underline">
          {doc.url} <ExternalLink className="size-3 shrink-0" aria-hidden />
        </a>
        <dl className="grid gap-x-6 gap-y-1 pt-1 text-xs @2xl/main:grid-cols-4">
          <div><dt className="text-muted">Origem</dt><dd>{ORIGINS[originOf(doc.url)].label}</dd></div>
          <div><dt className="text-muted">Fonte</dt><dd className="truncate font-mono" title={source?.name ?? ""}>{source?.slug ?? "—"}</dd></div>
          <div><dt className="text-muted">Trechos · caracteres</dt><dd className="tabular-nums">{list.length} · {chars.toLocaleString("pt-BR")}</dd></div>
          <div><dt className="text-muted">Importado em</dt><dd>{when(doc.fetched_at as string)}</dd></div>
        </dl>
      </header>

      <ol className="space-y-3">
        {list.map((c) => {
          const meta = c.metadata ?? {};
          const heading = Array.isArray(meta.heading_path) ? (meta.heading_path as string[]).join(" › ") : null;
          return (
            <li key={c.id} className="rounded-xl bg-surface p-4 shadow-sm">
              <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px] text-muted">
                <span className="rounded bg-surface-2 px-1.5 py-0.5 font-mono">#{c.chunk_index}</span>
                <span className="tabular-nums">{c.content.length.toLocaleString("pt-BR")} caracteres</span>
                {heading && <span className="truncate">{heading}</span>}
                {typeof meta.kind === "string" && <span className="rounded bg-surface-2 px-1.5 py-0.5">{meta.kind}</span>}
                {c.catalog_entry_id && (
                  <Link href={`/catalogo/${c.catalog_entry_id}`} className="text-accent hover:underline">
                    entrada do catálogo
                  </Link>
                )}
              </div>
              <pre className="max-h-96 overflow-auto font-sans text-sm leading-relaxed whitespace-pre-wrap">{c.content}</pre>
            </li>
          );
        })}
        {list.length === 0 && <li className="text-sm text-muted">Documento sem trechos.</li>}
      </ol>
    </div>
  );
}
