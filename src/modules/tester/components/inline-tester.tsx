"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Send, Stethoscope } from "lucide-react";
import { cn } from "@/lib/utils";
import { useEnvironmentId } from "@/modules/environments/components/environment-context";
import type { EnvironmentSummary } from "@/modules/environments/constants";
import type { CatalogEntry, CatalogParameter } from "@/modules/catalog/types";
import { documentedRows, type TestSeed, type TesterPrefill } from "@/modules/builder/tester-link";
import { suggestBody } from "@/modules/builder/generators/json";
import { fillPathParams } from "@/modules/builder/generators/common";
import {
  BODY_TYPES,
  HTTP_METHODS,
  READ_ONLY_METHODS,
  type BodyType,
  type HttpMethod,
  type KeyValue,
} from "../schemas";

const BODY_LABELS: Record<BodyType, string> = {
  none: "Sem corpo",
  json: "JSON",
  xml: "XML",
  text: "Texto",
  form: "Formulário (urlencoded)",
  multipart: "Multipart (arquivo)",
};
import { useExecuteRequest } from "../use-execute";
import { KeyValueEditor } from "./key-value-editor";
import { MultipartEditor } from "./multipart-editor";
import { ResponseView } from "./response-view";

const isJson = (s: string) => {
  try {
    JSON.parse(s);
    return true;
  } catch {
    return false;
  }
};

const fieldClass = "rounded-lg bg-surface px-3 py-2 text-sm placeholder:text-muted ring-1 ring-border transition focus:ring-2 focus:ring-accent focus:outline-none";

/**
 * Teste REST do catálogo. Com `entry`, é a aba Testar da API: método e caminho da documentação,
 * parâmetros obrigatórios já listados. Sem `entry`, é a Chamada livre: método e caminho editáveis
 * (qualquer caminho do Fluig), com pré-preenchimento opcional vindo do Histórico. Um componente só
 * para os dois casos: mesmos campos, mesma resposta e as mesmas regras.
 */
export function InlineTester({
  entry = null,
  parameters = [],
  environments,
  onDiagnose,
  seed = null,
  prefill = null,
}: {
  /** Entrada do catálogo; null = Chamada livre. */
  entry?: CatalogEntry | null;
  parameters?: CatalogParameter[];
  environments: EnvironmentSummary[];
  /** Chamada livre: método, caminho, parâmetros e corpo iniciais (ex.: "Abrir no catálogo" do Histórico). */
  prefill?: TesterPrefill | null;
  /** Valores da aba Código ("Testar com estes valores"); aplicados quando `key` muda. */
  seed?: TestSeed | null;
  /** Chamado ao clicar em "Diagnosticar este erro": leva um resumo pronto ao painel lateral. */
  onDiagnose?: (summary: string, environmentId: string) => void;
}) {
  const router = useRouter();
  const activeEnvs = environments.filter((e) => e.is_active);

  const free = entry === null;
  // Chamada livre: método e caminho são do usuário.
  const [freeMethod, setFreeMethod] = useState<HttpMethod>(prefill?.method ?? "GET");
  const [freePath, setFreePath] = useState(prefill?.path ?? "/api/public/2.0/users/getCurrent");
  const method = free ? freeMethod : ((entry.http_method ?? "GET").toUpperCase() as HttpMethod);
  // A documentação do REST antigo lista o caminho sem o prefixo da API pública.
  const basePath = free ? freePath : entry.kind === "rest_old" ? `/api/public${entry.path ?? ""}` : (entry.path ?? "/");
  const pathNames = useMemo(() => [...basePath.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]), [basePath]);
  const pathDocs = useMemo(
    () => new Map(parameters.filter((p) => p.location === "path").map((p) => [p.name, p] as const)),
    [parameters],
  );
  const docRows = useMemo(() => documentedRows(parameters), [parameters]);
  const canHaveBody = !["GET", "HEAD", "OPTIONS"].includes(method);
  const suggestion = useMemo(
    () => (canHaveBody && entry ? suggestBody(entry, parameters) : null),
    [canHaveBody, entry, parameters],
  );

  // Ambiente do seletor do cabeçalho.
  const envId = useEnvironmentId(activeEnvs);
  const [pathValues, setPathValues] = useState<Record<string, string>>({});
  const [query, setQuery] = useState<KeyValue[]>(prefill?.query ?? docRows.query);
  const [headers, setHeaders] = useState<KeyValue[]>(prefill?.headers ?? docRows.headers);
  const [body, setBody] = useState(prefill?.body ?? suggestion?.body ?? "");
  // Tipo do corpo começa deduzido do exemplo (JSON/XML); o usuário pode trocar.
  const [bodyType, setBodyType] = useState<BodyType>(
    prefill
      ? prefill.bodyType
      : canHaveBody && (suggestion?.body ?? "").trim()
      ? (suggestion!.body.trimStart().startsWith("<") ? "xml" : "json")
      : "none",
  );

  // Valores novos da aba Código: substitui o que está preenchido (padrão "ajustar estado durante o render").
  const [seenSeed, setSeenSeed] = useState(0);
  if (seed && seed.key !== seenSeed) {
    setSeenSeed(seed.key);
    setPathValues(seed.pathValues);
    setQuery(seed.query);
    setHeaders(seed.headers);
    setBody(seed.body);
    setBodyType(canHaveBody ? seed.bodyType : "none");
  }
  const { loading, response, error, execute } = useExecuteRequest(() => router.refresh());

  const env = environments.find((e) => e.id === envId);
  const writeBlocked = !!env && !env.allow_write_methods && !READ_ONLY_METHODS.includes(method);

  const { path: finalPath, missing } = fillPathParams(basePath, pathValues, "braces");
  const requiredEmpty = [...query, ...headers]
    .filter((r) => r.enabled && r.required && r.key && !r.value.trim())
    .map((r) => r.key);

  if (activeEnvs.length === 0) {
    return (
      <p className="rounded-xl bg-surface p-5 shadow-sm text-sm text-muted">
        Para testar aqui, cadastre e ative um ambiente Fluig em{" "}
        <Link href="/ambientes" className="text-accent hover:underline">Ambientes</Link>.
      </p>
    );
  }

  return (
    <section aria-label={free ? "Chamada livre" : "Testar esta API"} className="space-y-4 rounded-xl bg-surface p-5 shadow-sm">
      <div className="flex flex-wrap items-center gap-3">
        {free ? (
          <>
            <label htmlFor="free-method" className="sr-only">Método</label>
            <select
              id="free-method"
              value={freeMethod}
              onChange={(e) => setFreeMethod(e.target.value as HttpMethod)}
              className={cn(fieldClass, "font-mono text-xs font-medium")}
            >
              {HTTP_METHODS.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
            <label htmlFor="free-path" className="sr-only">Caminho</label>
            <input
              id="free-path"
              value={freePath}
              onChange={(e) => setFreePath(e.target.value)}
              placeholder="/api/public/2.0/users/getCurrent"
              spellCheck={false}
              autoComplete="off"
              className={cn(fieldClass, "min-w-0 flex-1 font-mono text-xs")}
            />
          </>
        ) : (
          <>
            <span className="rounded bg-accent/15 px-1.5 py-0.5 font-mono text-xs font-medium text-accent">{method}</span>
            <code className="min-w-0 flex-1 truncate font-mono text-xs text-muted" title={basePath}>{basePath}</code>
          </>
        )}
        {/* O ambiente é o do cabeçalho; aqui fica só a ação. */}
        <button
          type="button"
          title={env ? `Executar em ${env.name}` : "Escolha um ambiente no cabeçalho"}
          onClick={() =>
            void execute({ environmentId: envId, method, path: finalPath, query, headers, bodyType, body })
          }
          disabled={loading || !envId || writeBlocked || missing.length > 0}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60"
        >
          {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}
          Executar
        </button>
      </div>

      {!free && pathNames.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-semibold tracking-wide text-muted uppercase">Parâmetros de caminho</h4>
          <div className="grid gap-3 @md/main:grid-cols-2">
            {pathNames.map((name) => {
              const doc = pathDocs.get(name);
              const hint = doc ? [doc.data_type, doc.description].filter(Boolean).join(" · ") : undefined;
              return (
                <div key={name} className="space-y-1">
                  <label htmlFor={`ip-${name}`} className="text-xs font-medium">
                    {name} <span className="text-danger" title="Obrigatório">*</span>
                  </label>
                  <input
                    id={`ip-${name}`}
                    value={pathValues[name] ?? ""}
                    onChange={(e) => setPathValues((v) => ({ ...v, [name]: e.target.value }))}
                    placeholder={hint}
                    title={hint}
                    className={cn(fieldClass, "w-full font-mono")}
                    autoComplete="off"
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Query, Headers e Corpo sempre disponíveis (como no API Tester completo); os
          parâmetros documentados já vêm preenchidos, e dá para adicionar os seus. */}
      <div className="space-y-2">
        <h4 className="text-xs font-semibold tracking-wide text-muted uppercase">Parâmetros de query</h4>
        <KeyValueEditor label="Parâmetros de query" rows={query} onChange={setQuery} keyPlaceholder="parâmetro" />
      </div>

      <div className="space-y-2">
        <h4 className="text-xs font-semibold tracking-wide text-muted uppercase">Headers</h4>
        <KeyValueEditor label="Headers" rows={headers} onChange={setHeaders} keyPlaceholder="Header" />
      </div>

      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <h4 className="text-xs font-semibold tracking-wide text-muted uppercase">Corpo da requisição</h4>
          <label htmlFor="inline-body-type" className="sr-only">Tipo do corpo</label>
          <select
            id="inline-body-type"
            value={bodyType}
            onChange={(e) => setBodyType(e.target.value as BodyType)}
            className={cn(fieldClass, "py-1 text-xs")}
          >
            {BODY_TYPES.map((t) => (
              <option key={t} value={t}>{BODY_LABELS[t]}</option>
            ))}
          </select>
        </div>
        {bodyType === "multipart" && <MultipartEditor value={body} onChange={setBody} />}
        {bodyType !== "none" && bodyType !== "multipart" && (
          <>
            <label htmlFor="inline-body" className="sr-only">Corpo da requisição</label>
            <textarea
              id="inline-body"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={8}
              spellCheck={false}
              placeholder={bodyType === "json" ? '{\n  "chave": "valor"\n}' : bodyType === "xml" ? "<root>...</root>" : ""}
              className={cn(fieldClass, "w-full font-mono text-xs")}
            />
            {!canHaveBody && (
              <p className="text-xs text-muted">Requisições {method} normalmente não enviam corpo.</p>
            )}
            {suggestion?.source === "documentacao" && bodyType === "json" && !isJson(body) && (
              <p className="rounded-md border border-warning-line bg-warning-soft p-2 text-xs">
                O exemplo da documentação oficial não é um JSON válido (comentários ou vírgulas fora do padrão). Ajuste o
                corpo antes de enviar.
              </p>
            )}
            {suggestion?.source === "documentacao" && (
              <p className="text-xs text-muted">Preenchido com o exemplo da documentação oficial.</p>
            )}
            {suggestion?.source === "swagger" && (
              <p className="text-xs text-muted">Esqueleto dos campos do Swagger; remova os opcionais que não precisar.</p>
            )}
          </>
        )}
      </div>

      {writeBlocked && (
        <p role="alert" className="text-xs text-danger">
          O ambiente &quot;{env?.name}&quot; está em modo somente leitura. Habilite métodos de escrita em
          Ambientes para usar {method}.
        </p>
      )}
      {missing.length > 0 && (
        <p role="alert" className="text-xs text-danger">
          Preencha {missing.map((n) => `{${n}}`).join(", ")} no caminho antes de executar.
        </p>
      )}
      {requiredEmpty.length > 0 && (
        <p role="status" className="text-xs text-accent">
          Parâmetros obrigatórios sem valor segundo a documentação: {requiredEmpty.join(", ")}.
        </p>
      )}
      <p className="text-xs text-muted">
        A autenticação do ambiente é aplicada no servidor; credenciais nunca vão no navegador.
        {free ? " O caminho é relativo à URL base do ambiente do cabeçalho." : null}
      </p>

      {error && (
        <p role="alert" className="rounded-md border border-danger/40 bg-danger/10 p-3 text-sm text-danger">{error}</p>
      )}
      {response && (
        <div className="space-y-2">
          {onDiagnose && (response.status === null || response.status >= 400) && (
            <button
              type="button"
              onClick={() => onDiagnose(summarizeError(method, response), envId)}
              className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-surface-2 px-3.5 text-sm font-medium text-foreground transition active:scale-[0.98] hover:bg-border/70 disabled:pointer-events-none disabled:opacity-50"
            >
              <Stethoscope className="size-4 text-accent" aria-hidden />
              Diagnosticar este erro
            </button>
          )}
          <ResponseView response={response} showDiagnoseLink={!onDiagnose} />
        </div>
      )}
    </section>
  );
}

/** Resumo do erro para preencher o Diagnóstico (sem credenciais; a URL já vem mascarada). */
function summarizeError(method: HttpMethod, response: { status: number | null; statusText: string; url: string; error?: string; body: string }): string {
  const status = response.status === null ? "sem resposta" : `${response.status} ${response.statusText}`;
  const lines = [`${method} ${response.url} retornou ${status}.`];
  if (response.error) lines.push(`Erro: ${response.error}`);
  if (response.body?.trim()) lines.push("", "Corpo da resposta:", response.body.slice(0, 4000));
  return lines.join("\n");
}
