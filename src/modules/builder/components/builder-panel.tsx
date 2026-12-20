"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ExternalLink, MessageSquare, Send } from "lucide-react";
import { cn } from "@/lib/utils";
import { useEnvironmentId } from "@/modules/environments/components/environment-context";
import { resolveEndpoint } from "@/modules/soap/endpoint";
import { KindBadge, MethodBadge } from "@/modules/catalog/components/kind-badge";
import { generateSdkSnippets } from "../generators/sdk";
import { generateSoapSnippets, soapOperationFromCatalog } from "../generators/soap";
import type { BuilderEntry, BuilderEnvironment } from "../types";
import type { TestSeed } from "../tester-link";
import { RestBuilder } from "./rest-builder";
import { SnippetView } from "./snippet-view";

const fieldClass =
  "rounded-lg bg-surface px-3 py-2 text-sm placeholder:text-muted ring-1 ring-border transition focus:ring-2 focus:ring-accent focus:outline-none";
const PLACEHOLDER_BASE = "https://SEU_FLUIG";

export function BuilderPanel({
  data,
  environments,
  /** Esconde o link "Ver documentação no catálogo" quando o painel já está dentro do catálogo. */
  showCatalogLink = true,
  onAskAssistant,
  onTest,
}: {
  data: BuilderEntry;
  environments: BuilderEnvironment[];
  showCatalogLink?: boolean;
  /** Dentro do catálogo: abre o painel do assistente na própria tela em vez de ir ao módulo. */
  onAskAssistant?: (question: string) => void;
  /** Abre a aba Testar da mesma API (REST leva os valores preenchidos aqui). */
  onTest?: (seed?: Omit<TestSeed, "key">) => void;
}) {
  const { entry } = data;
  // URL base do código: a do ambiente do cabeçalho, ou um marcador se o usuário preferir.
  const globalId = useEnvironmentId(environments);
  const [usePlaceholder, setUsePlaceholder] = useState(false);
  const envId = usePlaceholder ? "" : globalId;
  const env = environments.find((e) => e.id === envId);

  const question = `Explique como usar ${entry.name} e mostre um exemplo de código, citando a documentação oficial.`;

  return (
    <div className="space-y-4">
      <header className="space-y-2 rounded-xl bg-surface p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <MethodBadge method={entry.http_method} />
          <h2 className="text-lg font-semibold tracking-tight break-all">{entry.name}</h2>
          <KindBadge kind={entry.kind} />
          {entry.is_deprecated && (
            <span className="rounded border border-danger/40 px-1.5 py-0.5 text-xs text-danger">Depreciado</span>
          )}
        </div>
        {entry.path && <p className="font-mono text-xs text-muted break-all">{entry.path}</p>}
        {entry.summary && <p className="text-sm">{entry.summary}</p>}
        <div className="flex flex-wrap items-center gap-3 pt-1 text-sm">
          {showCatalogLink && (
            <Link href={`/catalogo/${entry.id}`} className="text-accent hover:underline">
              Ver documentação no catálogo
            </Link>
          )}
          <a
            href={entry.source_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-accent hover:underline"
          >
            Fonte oficial <ExternalLink className="size-3" aria-hidden />
          </a>
          {onAskAssistant ? (
            <button type="button" onClick={() => onAskAssistant(question)} className="inline-flex items-center gap-1 text-accent hover:underline">
              <MessageSquare className="size-3.5" aria-hidden />
              Pedir ajuda ao assistente
            </button>
          ) : (
            <Link
              href={`/assistente?ask=${encodeURIComponent(question)}`}
              className="inline-flex items-center gap-1 text-accent hover:underline"
            >
              <MessageSquare className="size-3.5" aria-hidden />
              Pedir ajuda ao assistente
            </Link>
          )}
        </div>
      </header>

      {entry.kind !== "sdk" && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-muted">
            <input type="checkbox" checked={usePlaceholder} onChange={(e) => setUsePlaceholder(e.target.checked)} className="accent-[var(--primary)]" />
            Usar marcador no lugar da URL
          </label>
          <span className="text-xs text-muted">
            {usePlaceholder || !env ? "O código usa https://SEU_FLUIG como URL base." : `O código usa a URL de ${env.name}, o ambiente do cabeçalho.`} Credenciais nunca são incluídas.
          </span>
        </div>
      )}

      {entry.kind === "rest_new" || entry.kind === "rest_old" ? (
        <RestBuilder data={data} baseUrl={env?.base_url ?? PLACEHOLDER_BASE} onTest={onTest} />
      ) : entry.kind === "soap" ? (
        <SoapBuilder data={data} baseUrl={env?.base_url} onTest={onTest ? () => onTest() : undefined} />
      ) : (
        <SdkBuilder data={data} />
      )}
    </div>
  );
}

/* ---------------------------------- REST ---------------------------------- */

/* ---------------------------------- SOAP ---------------------------------- */

const CREDENTIAL_NAMES = /^(user|username|login|usuario|password|senha)$/i;

function SoapBuilder({ data, baseUrl, onTest }: { data: BuilderEntry; baseUrl?: string; onTest?: () => void }) {
  const { entry, parameters } = data;
  const imported = data.soapOperation;
  const op = useMemo(() => imported ?? soapOperationFromCatalog(entry, parameters), [imported, entry, parameters]);
  const [values, setValues] = useState<Record<string, string>>({});

  const scalarParams = op.input.params.filter(
    (p) => !p.children?.length && !p.placeholder && !CREDENTIAL_NAMES.test(p.name),
  );

  const endpoint = imported
    ? imported.endpoint
      ? resolveEndpoint(baseUrl, imported.endpoint)
      : ""
    : `${(baseUrl ?? PLACEHOLDER_BASE).replace(/\/+$/, "")}/webdesk/${op.service}`;

  const notes = imported
    ? ["Gerado a partir do WSDL que você importou: endpoint, namespace e SOAPAction são os do WSDL."]
    : [
        "Gerado só com os dados do catálogo (TDN). Namespace e SOAPAction não são documentados e ficam como marcadores; importe o WSDL do serviço na aba Testar para obtê-los.",
        "O endereço foi derivado do padrão /webdesk/<Serviço> das URLs de WSDL citadas na documentação. Confirme no WSDL.",
      ];

  const snippets = generateSoapSnippets(op, endpoint, values, notes);

  return (
    <div className="space-y-4">
      {scalarParams.length > 0 && (
        <section aria-label="Argumentos" className="space-y-3 rounded-xl bg-surface p-5 shadow-sm">
          <h3 className="text-sm font-semibold">Argumentos</h3>
          <p className="text-xs text-muted">
            Usuário e senha entram como marcadores (<code className="font-mono">SEU_USUARIO</code>/
            <code className="font-mono">SUA_SENHA</code>) nos exemplos.
          </p>
          <div className="grid gap-3 @md/main:grid-cols-2">
            {scalarParams.map((p) => (
              <div key={p.name} className="space-y-1">
                <label htmlFor={`a-${p.name}`} className="text-xs font-medium">
                  {p.name} <span className="text-muted">({p.type})</span>
                </label>
                <input
                  id={`a-${p.name}`}
                  value={values[p.name] ?? ""}
                  onChange={(e) => setValues((v) => ({ ...v, [p.name]: e.target.value }))}
                  className={cn(fieldClass, "w-full font-mono")}
                  autoComplete="off"
                />
              </div>
            ))}
          </div>
        </section>
      )}

      <SnippetView snippets={snippets} />

      {onTest && (
        <p className="text-sm">
          <button
            type="button"
            onClick={onTest}
            className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-surface-2 px-3.5 text-sm font-medium text-foreground transition active:scale-[0.98] hover:bg-border/70"
          >
            <Send className="size-4 text-accent" aria-hidden />
            {data.soapWsdlId ? "Testar nesta página" : "Importar o WSDL e testar"}
          </button>
        </p>
      )}
    </div>
  );
}

/* ----------------------------------- SDK ---------------------------------- */

function SdkBuilder({ data }: { data: BuilderEntry }) {
  const { entry, parameters, sdkAccessor } = data;
  const [className, methodName] = entry.name.includes(".") ? entry.name.split(".") : [entry.name, ""];

  const snippets = useMemo(
    () => generateSdkSnippets({ className, methodName, parameters, accessor: sdkAccessor }),
    [className, methodName, parameters, sdkAccessor],
  );

  return (
    <div className="space-y-4">
      {entry.path && (
        <p className="rounded-lg bg-surface-2 p-3 font-mono text-xs break-all">
          <span className="text-muted">Assinatura (Javadoc): </span>
          {entry.path}
        </p>
      )}
      {entry.compatibility_notes && (
        <p className="rounded-md border border-danger/40 bg-danger/10 p-3 text-xs text-danger">
          {entry.compatibility_notes}
        </p>
      )}
      <SnippetView snippets={snippets} />
    </div>
  );
}
