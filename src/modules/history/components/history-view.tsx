import Link from "next/link";
import { BookOpen, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, FileCode2, History, Network, Stethoscope } from "lucide-react";
import { cn } from "@/lib/utils";
import { listEnvironments } from "@/modules/environments/queries";
import { buildTesterHref } from "@/modules/builder/tester-link";
import { getHistoryDetail, historyCounts, listHistory } from "../queries";
import { historyToPrefill } from "../reopen";
import { HISTORY_PAGE_SIZE, HistorySearchSchema, historyQueryString, type HistoryDetail, type HistoryRow, type HistorySearch } from "../schemas";
import { DeleteFilteredButton, DeleteHistoryItemButton } from "./delete-buttons";
import { HistoryDrawer } from "./history-drawer";
import { HistoryFilters } from "./history-filters";

type RawSearchParams = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

const dateFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "medium" });
const int = (n: number) => n.toLocaleString("pt-BR");

function statusClass(status: number | null) {
  if (status === null) return "bg-danger/12 text-danger";
  if (status >= 200 && status < 300) return "bg-success/12 text-success";
  if (status >= 300 && status < 400) return "bg-accent/12 text-accent";
  return "bg-danger/12 text-danger";
}

function pretty(body: string | null) {
  if (!body) return "(vazio)";
  if (/^\s*[{[]/.test(body)) {
    try {
      return JSON.stringify(JSON.parse(body), null, 2);
    } catch {
      /* mantém o original */
    }
  }
  return body;
}

/** Ícone do tipo (como o da origem na Base de conhecimento). */
function KindIcon({ kind }: { kind: HistoryRow["kind"] }) {
  const Icon = kind === "soap" ? FileCode2 : Network;
  const color = kind === "soap" ? "var(--chart-3)" : "var(--chart-1)";
  return (
    <span
      className="grid size-9 shrink-0 place-items-center rounded-lg"
      style={{ background: `color-mix(in oklab, ${color} 14%, transparent)`, color }}
      aria-hidden
    >
      <Icon className="size-4" />
    </span>
  );
}

function Kpi({ label, value, hint, tone }: { label: string; value: string; hint: string; tone?: "success" | "danger" }) {
  return (
    <div className="rounded-xl bg-surface p-4 shadow-sm">
      <p className="text-sm text-muted">{label}</p>
      <p className={cn("mt-1.5 text-[28px] leading-none font-semibold tracking-tight tabular-nums", tone === "success" && "text-success", tone === "danger" && "text-danger")}>
        {value}
      </p>
      <p className="mt-2 text-xs text-muted">{hint}</p>
    </div>
  );
}

function HeadersTable({ headers }: { headers: Record<string, string> | null }) {
  const entries = Object.entries(headers ?? {});
  if (entries.length === 0) return <p className="text-xs text-muted">(nenhum)</p>;
  return (
    <table className="w-full text-left text-xs">
      <tbody className="divide-y divide-border/60">
        {entries.map(([k, v]) => (
          <tr key={k}>
            <th scope="row" className="py-1 pr-3 align-top font-mono font-medium">
              {k}
            </th>
            <td className="py-1 font-mono break-all text-muted">{v}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Parte do detalhe, recolhível (o corpo da resposta já abre). */
function Part({ title, open = false, children }: { title: string; open?: boolean; children: React.ReactNode }) {
  return (
    <details className="group rounded-xl ring-1 ring-border/60" open={open}>
      <summary className="cursor-pointer list-none rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors hover:bg-surface-2/50 [&::-webkit-details-marker]:hidden">
        {title}
      </summary>
      <div className="border-t border-border/60 p-3.5">{children}</div>
    </details>
  );
}

const ghost =
  "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-surface-2 px-3.5 text-sm font-medium text-foreground transition active:scale-[0.98] hover:bg-border/70";

function Detail({
  item,
  isMine,
  closeHref,
  testerHref,
  environmentName,
}: {
  item: HistoryDetail;
  isMine: boolean;
  closeHref: string;
  testerHref: string | null;
  environmentName: string | null;
}) {
  const [url, operation] = item.url.split(" :: ");
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-md bg-surface-2 px-1.5 py-0.5 font-mono font-semibold">{item.method}</span>
        <span className={cn("rounded-md px-1.5 py-0.5 font-mono font-medium", statusClass(item.status_code))}>{item.status_code ?? "Sem resposta"}</span>
        <span className="text-muted tabular-nums">{item.duration_ms ?? "-"} ms</span>
        <span className="text-muted tabular-nums">{dateFormat.format(new Date(item.created_at))}</span>
      </div>
      <div className="grid gap-2 @xl/main:grid-cols-2">
        <div className="min-w-0 rounded-lg bg-surface-2/60 px-3 py-2.5">
          <p className="text-[11px] tracking-wide text-muted uppercase">Ambiente</p>
          <p className="mt-0.5 truncate text-sm font-medium">{environmentName ?? "removido"}</p>
        </div>
        {operation && (
          <div className="min-w-0 rounded-lg bg-surface-2/60 px-3 py-2.5">
            <p className="text-[11px] tracking-wide text-muted uppercase">Operação SOAP</p>
            <p className="mt-0.5 truncate font-mono text-sm">{operation}</p>
          </div>
        )}
      </div>
      <p className="rounded-lg bg-surface-2 px-3 py-2 font-mono text-xs break-all">{url}</p>

      {item.error && (
        <p role="alert" className="flex items-start gap-2 rounded-lg bg-danger/10 px-3 py-2.5 text-sm text-danger">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {item.error}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {testerHref && (
          <Link href={testerHref} className={ghost}>
            <BookOpen className="size-4 text-accent" aria-hidden />
            Abrir no catálogo
          </Link>
        )}
        <Link href={`/diagnostico?history=${item.id}`} className={ghost}>
          <Stethoscope className="size-4 text-accent" aria-hidden />
          Diagnosticar
        </Link>
        {isMine && <DeleteHistoryItemButton id={item.id} closeHref={closeHref} />}
      </div>

      <p className="text-xs text-muted">Headers de autenticação e campos sensíveis foram mascarados (***) antes de gravar. Corpos longos são truncados.</p>

      <Part title="Headers da requisição">
        <HeadersTable headers={item.request_headers} />
      </Part>
      <Part title="Corpo da requisição">
        <pre className="max-h-72 overflow-auto font-mono text-xs break-words whitespace-pre-wrap">{pretty(item.request_body)}</pre>
      </Part>
      <Part title="Headers da resposta">
        <HeadersTable headers={item.response_headers} />
      </Part>
      <Part title="Corpo da resposta" open>
        <pre className="max-h-[28rem] overflow-auto font-mono text-xs break-words whitespace-pre-wrap">{pretty(item.response_body)}</pre>
      </Part>
    </>
  );
}

const RESULT_TABS = [
  { id: undefined, label: "Todas" },
  { id: "ok", label: "Sucesso" },
  { id: "erro", label: "Com erro" },
] as const;

/**
 * Histórico no padrão das Avaliações e da Base de conhecimento: cabeçalho, números, abas por
 * resultado com contagem, busca e filtros numa linha, lista paginada e o detalhe num painel lateral.
 */
export async function HistoryView({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const raw = await searchParams;
  const search: HistorySearch = HistorySearchSchema.parse({
    q: first(raw.q),
    kind: first(raw.kind),
    status: first(raw.status),
    period: first(raw.period),
    env: first(raw.env),
    mine: first(raw.mine),
    page: first(raw.page),
  });
  const itemId = first(raw.item);
  const { page: _page, ...filter } = search;
  void _page;

  const [environments, { rows, total, userId }, counts, detail] = await Promise.all([
    listEnvironments(),
    listHistory(search),
    historyCounts(filter),
    itemId ? getHistoryDetail(itemId) : Promise.resolve(null),
  ]);
  const envById = new Map(environments.map((e) => [e.id, e]));
  const filtered = Boolean(filter.q || filter.kind || filter.status || filter.period || filter.env);
  const totalPages = Math.max(1, Math.ceil(total / HISTORY_PAGE_SIZE));
  const successRate = counts.total ? Math.round((counts.ok / counts.total) * 100) : null;

  const hrefWith = (patch: Partial<HistorySearch>, extra: Record<string, string> = {}) => {
    const qs = historyQueryString({ ...search, ...patch }, extra);
    return qs ? `/historico?${qs}` : "/historico";
  };
  const closeHref = hrefWith({});

  let testerHref: string | null = null;
  if (detail) {
    const env = detail.environment_id ? envById.get(detail.environment_id) : undefined;
    const prefill = historyToPrefill(detail, env?.base_url ?? null);
    if (prefill) testerHref = buildTesterHref(prefill).href;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold tracking-wide text-muted uppercase">Catálogo</p>
          <h1 className="text-2xl font-semibold tracking-tight">Histórico de chamadas</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            As chamadas REST e SOAP feitas pelo catálogo, de todos os membros do workspace, com credenciais mascaradas. Abra uma para ver o detalhe, repetir no
            catálogo ou diagnosticar.
          </p>
        </div>
        <Link href="/catalogo" className={ghost}>
          <BookOpen className="size-4 text-accent" aria-hidden />
          Ir para o catálogo
        </Link>
      </div>

      <div className="grid gap-3 @md/main:grid-cols-2 @4xl/main:grid-cols-4">
        <Kpi label="Chamadas" value={int(counts.total)} hint={filter.period ? "no período escolhido" : "com os filtros atuais"} />
        <Kpi label="Taxa de sucesso" value={successRate === null ? "—" : `${successRate}%`} hint={`${int(counts.ok)} com status 2xx`} tone={successRate !== null && successRate >= 90 ? "success" : undefined} />
        <Kpi label="Com erro" value={int(counts.erro)} hint="status fora de 2xx ou sem resposta" tone={counts.erro > 0 ? "danger" : undefined} />
        <Kpi label="REST · SOAP" value={`${int(counts.rest)} · ${int(counts.soap)}`} hint="por tipo de chamada" />
      </div>

      <section className="space-y-3 rounded-xl bg-surface p-4 shadow-sm">
        <div className="-mx-1 flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2">
          <nav className="flex flex-wrap gap-1" aria-label="Resultado">
            {RESULT_TABS.map((t) => {
              const active = filter.status === t.id;
              const n = t.id === "ok" ? counts.ok : t.id === "erro" ? counts.erro : counts.total;
              return (
                <Link
                  key={t.label}
                  href={hrefWith({ status: t.id, page: 1 })}
                  scroll={false}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm transition-colors",
                    active ? "bg-surface-2 font-medium text-foreground" : "text-muted hover:bg-surface-2/60 hover:text-foreground",
                  )}
                >
                  {t.id === "ok" ? <CircleCheck className="size-3.5" aria-hidden /> : t.id === "erro" ? <CircleAlert className="size-3.5" aria-hidden /> : null}
                  {t.label}
                  <span
                    className={cn(
                      "rounded-full px-1.5 text-[11px] tabular-nums",
                      active ? "bg-primary text-primary-foreground" : "bg-surface-2 text-muted",
                      t.id === "erro" && n > 0 && !active && "bg-danger/12 text-danger",
                    )}
                  >
                    {int(n)}
                  </span>
                </Link>
              );
            })}
          </nav>
          {userId && total > 0 && <DeleteFilteredButton filter={filter} filtered={filtered} />}
        </div>

        <HistoryFilters key={JSON.stringify(filter)} filter={filter} environments={environments.map((e) => ({ id: e.id, name: e.name }))} />

        {rows.length === 0 ? (
          <div className="py-10 text-center">
            <History className="mx-auto size-6 text-muted" aria-hidden />
            <p className="mt-2 font-medium">{filtered || filter.mine ? "Nenhuma chamada com estes filtros" : "Nenhuma chamada ainda"}</p>
            <p className="mt-1 text-sm text-muted">
              {filtered || filter.mine ? "Troque a busca, o resultado ou os filtros." : "As chamadas feitas pelo catálogo (aba Testar e Chamada livre) aparecem aqui."}
            </p>
          </div>
        ) : (
          <ul className="space-y-1.5">
            {rows.map((row) => {
              const [url, operation] = row.url.split(" :: ");
              const active = detail?.id === row.id;
              const envName = row.environment_id ? (envById.get(row.environment_id)?.name ?? "ambiente removido") : "ambiente removido";
              return (
                <li key={row.id}>
                  <Link
                    href={hrefWith({}, { item: row.id })}
                    scroll={false}
                    aria-current={active ? "true" : undefined}
                    className={cn(
                      "group flex items-center gap-3 rounded-xl px-3 py-2.5 ring-1 ring-border/50 transition-colors hover:ring-border",
                      active && "ring-2 ring-accent",
                    )}
                  >
                    <KindIcon kind={row.kind} />
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="shrink-0 rounded-md bg-surface-2 px-1.5 font-mono text-[11px] font-semibold">{row.method}</span>
                        <span className={cn("shrink-0 rounded-md px-1.5 font-mono text-[11px] font-medium", statusClass(row.status_code))}>{row.status_code ?? "ERR"}</span>
                        <span className="truncate font-mono text-xs" title={url}>
                          {operation ? `${operation} · ${url}` : url}
                        </span>
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-muted">
                        {envName} · {row.duration_ms ?? "-"} ms
                        {row.user_id !== userId ? " · outro membro" : ""}
                        {row.error ? <span className="text-danger"> · {row.error}</span> : null}
                      </span>
                    </span>
                    <span className="hidden w-32 shrink-0 text-right text-xs text-muted tabular-nums @3xl/main:block">{dateFormat.format(new Date(row.created_at))}</span>
                    <ChevronRight className="size-4 shrink-0 text-muted transition group-hover:translate-x-0.5" aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}

        {totalPages > 1 && (
          <nav aria-label="Páginas" className="flex items-center justify-between pt-1 text-sm">
            <span className="text-muted tabular-nums">
              Página {search.page} de {totalPages} · {int(total)} {total === 1 ? "chamada" : "chamadas"}
            </span>
            <span className="flex gap-2">
              {search.page > 1 && (
                <Link href={hrefWith({ page: search.page - 1 })} className="inline-flex items-center gap-1 rounded-lg bg-surface-2 px-3 py-1.5 hover:bg-border/70">
                  <ChevronLeft className="size-4" aria-hidden /> Anterior
                </Link>
              )}
              {search.page < totalPages && (
                <Link href={hrefWith({ page: search.page + 1 })} className="inline-flex items-center gap-1 rounded-lg bg-surface-2 px-3 py-1.5 hover:bg-border/70">
                  Próxima <ChevronRight className="size-4" aria-hidden />
                </Link>
              )}
            </span>
          </nav>
        )}
      </section>

      {itemId && (
        <HistoryDrawer closeHref={closeHref} title={detail ? (detail.kind === "soap" ? "Chamada SOAP" : "Chamada REST") : "Registro não encontrado"}>
          {detail ? (
            <Detail
              item={detail}
              isMine={detail.user_id === userId}
              closeHref={closeHref}
              testerHref={testerHref}
              environmentName={detail.environment_id ? (envById.get(detail.environment_id)?.name ?? null) : null}
            />
          ) : (
            <p className="text-sm text-muted">O registro pode ter sido excluído.</p>
          )}
        </HistoryDrawer>
      )}
    </div>
  );
}
