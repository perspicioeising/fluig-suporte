"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Save, Send } from "lucide-react";
import { cn } from "@/lib/utils";
import { CurrentEnvironment } from "@/modules/environments/components/current-environment";
import { useEnvironment, useEnvironmentId } from "@/modules/environments/components/environment-context";
import type { EnvironmentSummary } from "@/modules/environments/constants";
import type { TesterPrefill } from "@/modules/builder/tester-link";
import { saveRequest } from "../actions";
import {
  BODY_TYPES,
  HTTP_METHODS,
  READ_ONLY_METHODS,
  type BodyType,
  type CollectionWithRequests,
  type HistoryItem,
  type HttpMethod,
  type KeyValue,
  type SavedRequest,
} from "../schemas";
import { useExecuteRequest } from "../use-execute";
import { KeyValueEditor } from "./key-value-editor";
import { MultipartEditor } from "./multipart-editor";
import { ResponseView } from "./response-view";
import { TesterSidebar } from "./tester-sidebar";

const BODY_LABELS: Record<BodyType, string> = {
  none: "Sem corpo",
  json: "JSON",
  xml: "XML",
  text: "Texto",
  form: "Formulário (urlencoded)",
  multipart: "Multipart (arquivo)",
};

const fieldClass =
  "rounded-lg bg-surface px-3 py-2 text-sm placeholder:text-muted ring-1 ring-border transition focus:ring-2 focus:ring-accent focus:outline-none";

function guessBodyType(body: string | null): BodyType {
  if (!body) return "none";
  const t = body.trimStart();
  if (t.startsWith("{") || t.startsWith("[")) return "json";
  if (t.startsWith("<")) return "xml";
  return "text";
}

export function TesterWorkspace({
  environments,
  collections,
  history,
  prefill,
}: {
  environments: EnvironmentSummary[];
  collections: CollectionWithRequests[];
  history: HistoryItem[];
  /** Vindo do Construtor/Catálogo: ambiente, método, caminho, parâmetros e corpo já preenchidos. */
  prefill?: TesterPrefill | null;
}) {
  const router = useRouter();
  const activeEnvs = environments.filter((e) => e.is_active);

  // Ambiente do seletor do cabeçalho. Reabrir uma requisição de outro ambiente troca o ambiente global.
  const envCtx = useEnvironment();
  const envId = useEnvironmentId(activeEnvs);
  const setEnvId = (id: string) => {
    if (id !== envId) envCtx?.select(id);
  };
  const [method, setMethod] = useState<HttpMethod>(prefill?.method ?? "GET");
  const [path, setPath] = useState(prefill?.path ?? "/");
  const [query, setQuery] = useState<KeyValue[]>(prefill?.query ?? []);
  const [headers, setHeaders] = useState<KeyValue[]>(prefill?.headers ?? []);
  const [bodyType, setBodyType] = useState<BodyType>(prefill?.bodyType ?? "none");
  const [body, setBody] = useState(prefill?.body ?? "");
  const [reqTab, setReqTab] = useState<"params" | "headers" | "body">(
    prefill && prefill.query.length === 0 && prefill.body ? "body" : "params",
  );

  const { loading, response, error, execute, reset } = useExecuteRequest(() => router.refresh());

  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState("");
  const [saveCollection, setSaveCollection] = useState("");
  const [newCollection, setNewCollection] = useState("");
  const [saveMessage, setSaveMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const env = environments.find((e) => e.id === envId);
  const writeBlocked =
    !!env && !env.allow_write_methods && !READ_ONLY_METHODS.includes(method);

  // {param} no caminho: a URL não é válida enquanto não for substituído.
  const unresolved = [...path.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]);
  // Obrigatórios da documentação ainda sem valor (aviso; não bloqueia o envio).
  const requiredEmpty = [...query, ...headers]
    .filter((r) => r.enabled && r.required && r.key && !r.value.trim())
    .map((r) => r.key);

  function send() {
    void execute({ environmentId: envId, method, path, query, headers, bodyType, body });
  }

  function loadSaved(request: SavedRequest) {
    setMethod(request.method);
    setPath(request.path);
    setQuery(request.query ?? []);
    setHeaders(request.headers ?? []);
    setBodyType(request.body_type);
    setBody(request.body ?? "");
    if (request.environment_id && environments.some((e) => e.id === request.environment_id)) {
      setEnvId(request.environment_id);
    }
    reset();
  }

  function loadHistory(item: HistoryItem) {
    try {
      const url = new URL(item.url);
      const itemEnv = environments.find((e) => e.id === item.environment_id);
      const basePath = itemEnv ? new URL(itemEnv.base_url).pathname.replace(/\/+$/, "") : "";
      const relative = url.pathname.startsWith(basePath) ? url.pathname.slice(basePath.length) : url.pathname;

      setPath(relative || "/");
      setQuery([...url.searchParams.entries()].map(([key, value]) => ({ key, value: value === "***" ? "" : value, enabled: true })));
    } catch {
      setPath("/");
      setQuery([]);
    }
    setMethod((HTTP_METHODS as readonly string[]).includes(item.method) ? (item.method as HttpMethod) : "GET");
    setHeaders(
      Object.entries(item.request_headers ?? {})
        .filter(([k, v]) => v !== "***" && !["accept", "user-agent", "content-type"].includes(k.toLowerCase()))
        .map(([key, value]) => ({ key, value, enabled: true })),
    );
    setBody(item.request_body ?? "");
    setBodyType(guessBodyType(item.request_body));
    if (item.environment_id && environments.some((e) => e.id === item.environment_id)) {
      setEnvId(item.environment_id);
    }
    reset();
  }

  async function save() {
    setSaveMessage(null);
    const result = await saveRequest({
      name: saveName,
      collectionId: saveCollection || undefined,
      newCollectionName: saveCollection ? undefined : newCollection,
      environmentId: envId || null,
      method,
      path: path.trim() || "/",
      query,
      headers,
      bodyType,
      body: bodyType === "none" ? undefined : body,
    });
    setSaveMessage({ ok: result.ok, text: result.message });
    if (result.ok) {
      setSaveName("");
      setNewCollection("");
      router.refresh();
    }
  }

  if (environments.length === 0) {
    return (
      <p className="rounded-xl bg-surface p-6 shadow-sm text-sm text-muted">
        Nenhum ambiente cadastrado. Cadastre um ambiente Fluig em{" "}
        <Link href="/ambientes" className="text-accent hover:underline">
          Ambientes
        </Link>{" "}
        para começar.
      </p>
    );
  }

  return (
    <div className="grid gap-4 @2xl/main:grid-cols-[18rem_minmax(0,1fr)]">
      <TesterSidebar
        collections={collections}
        history={history}
        onLoadSaved={loadSaved}
        onLoadHistory={loadHistory}
        onChanged={() => router.refresh()}
      />

      <div className="min-w-0 space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
          className="space-y-3 rounded-xl bg-surface p-5 shadow-sm"
        >
          <CurrentEnvironment label={env && !env.allow_write_methods ? "Ambiente (somente leitura)" : "Ambiente"} />
          {!envId && (
            <p className="rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning">
              O ambiente do cabeçalho está inativo ou não existe mais. Troque de ambiente para enviar.
            </p>
          )}
          <div className="flex flex-col gap-2 @xl/main:flex-row">
            <div className="flex gap-2">
              <label className="sr-only" htmlFor="method">
                Método HTTP
              </label>
              <select
                id="method"
                value={method}
                onChange={(e) => setMethod(e.target.value as HttpMethod)}
                className={cn(fieldClass, "w-28 font-mono font-medium")}
              >
                {HTTP_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex min-w-0 flex-1 items-center gap-2">
              <span className="hidden max-w-[40%] truncate font-mono text-xs text-muted @2xl/main:block" title={env?.base_url}>
                {env?.base_url}
              </span>
              <label className="sr-only" htmlFor="path">
                Caminho
              </label>
              <input
                id="path"
                value={path}
                onChange={(e) => setPath(e.target.value)}
                placeholder="/api/public/..."
                className={cn(fieldClass, "min-w-0 flex-1 font-mono")}
                autoComplete="off"
                spellCheck={false}
              />
            </div>

            <div className="flex gap-2">
              <button
                type="submit"
                disabled={loading || !envId || writeBlocked || unresolved.length > 0}
                className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60"
              >
                {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}
                Enviar
              </button>
              <button
                type="button"
                onClick={() => setSaveOpen((v) => !v)}
                aria-expanded={saveOpen}
                className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-surface-2 px-3.5 text-sm font-medium text-foreground transition active:scale-[0.98] hover:bg-border/70 disabled:pointer-events-none disabled:opacity-50"
              >
                <Save className="size-4" aria-hidden />
                Salvar
              </button>
            </div>
          </div>

          {writeBlocked && (
            <p role="alert" className="text-xs text-danger">
              O ambiente &quot;{env?.name}&quot; está em modo somente leitura. Habilite métodos de escrita em
              Ambientes para usar {method}.
            </p>
          )}

          {unresolved.length > 0 && (
            <p role="alert" className="text-xs text-danger">
              Substitua {unresolved.map((n) => `{${n}}`).join(", ")} no caminho antes de enviar.
            </p>
          )}
          {requiredEmpty.length > 0 && (
            <p role="status" className="text-xs text-accent">
              Parâmetros obrigatórios sem valor segundo a documentação: {requiredEmpty.join(", ")}.
            </p>
          )}

          {saveOpen && (
            <div className="space-y-2 rounded-lg bg-surface-2 p-3">
              <div className="grid gap-2 @xl/main:grid-cols-3">
                <div className="space-y-1">
                  <label htmlFor="save-name" className="text-xs font-medium">Nome da requisição</label>
                  <input id="save-name" value={saveName} onChange={(e) => setSaveName(e.target.value)} className={cn(fieldClass, "w-full")} />
                </div>
                <div className="space-y-1">
                  <label htmlFor="save-collection" className="text-xs font-medium">Coleção</label>
                  <select id="save-collection" value={saveCollection} onChange={(e) => setSaveCollection(e.target.value)} className={cn(fieldClass, "w-full")}>
                    <option value="">Nova coleção...</option>
                    {collections.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                {!saveCollection && (
                  <div className="space-y-1">
                    <label htmlFor="save-new" className="text-xs font-medium">Nome da nova coleção</label>
                    <input id="save-new" value={newCollection} onChange={(e) => setNewCollection(e.target.value)} className={cn(fieldClass, "w-full")} />
                  </div>
                )}
              </div>
              <p className="text-xs text-muted">
                Não salve tokens ou senhas em headers: as credenciais do ambiente já são aplicadas automaticamente.
              </p>
              <div className="flex items-center gap-3">
                <button type="button" onClick={() => void save()} className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90">
                  Salvar na coleção
                </button>
                {saveMessage && (
                  <span role="status" className={cn("text-xs", saveMessage.ok ? "text-success" : "text-danger")}>
                    {saveMessage.text}
                  </span>
                )}
              </div>
            </div>
          )}

          <div role="tablist" aria-label="Configuração da requisição" className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-lg bg-surface-2 p-1">
            {(
              [
                ["params", `Parâmetros (${query.filter((q) => q.enabled && q.key).length})`],
                ["headers", `Headers (${headers.filter((h) => h.enabled && h.key).length})`],
                ["body", "Corpo"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={reqTab === id}
                onClick={() => setReqTab(id)}
                className={cn(
                  "px-3 py-1.5 text-sm text-muted hover:text-foreground",
                  reqTab === id && "rounded-md bg-surface text-foreground shadow-sm",
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {reqTab === "params" && (
            <KeyValueEditor label="Parâmetros de query" rows={query} onChange={setQuery} keyPlaceholder="parâmetro" />
          )}
          {reqTab === "headers" && (
            <KeyValueEditor label="Headers" rows={headers} onChange={setHeaders} keyPlaceholder="Header" />
          )}
          {reqTab === "body" && (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <label htmlFor="body-type" className="text-xs font-medium">Tipo</label>
                <select id="body-type" value={bodyType} onChange={(e) => setBodyType(e.target.value as BodyType)} className={cn(fieldClass, "py-1")}>
                  {BODY_TYPES.map((t) => (
                    <option key={t} value={t}>{BODY_LABELS[t]}</option>
                  ))}
                </select>
              </div>
              {bodyType === "multipart" && <MultipartEditor value={body} onChange={setBody} />}
              {bodyType !== "none" && bodyType !== "multipart" && (
                <>
                  <label htmlFor="body" className="sr-only">Corpo da requisição</label>
                  <textarea
                    id="body"
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    rows={10}
                    spellCheck={false}
                    placeholder={bodyType === "json" ? '{\n  "chave": "valor"\n}' : bodyType === "xml" ? "<root>...</root>" : ""}
                    className={cn(fieldClass, "w-full font-mono text-xs")}
                  />
                  {["GET", "HEAD"].includes(method) && (
                    <p className="text-xs text-muted">Requisições {method} não enviam corpo.</p>
                  )}
                </>
              )}
            </div>
          )}
        </form>

        {error && (
          <p role="alert" className="rounded-md border border-danger/40 bg-danger/10 p-3 text-sm text-danger">
            {error}
          </p>
        )}
        {response && <ResponseView response={response} />}
      </div>
    </div>
  );
}
