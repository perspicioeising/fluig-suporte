"use client";

import { useActionState, useState, useTransition } from "react";
import { Check, Copy, KeyRound, LoaderCircle, PlugZap, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { createWidgetToken, revokeWidgetToken, type TokenActionState } from "../actions";
import type { WidgetTokenRow } from "../queries";

type Env = { id: string; name: string; portal: boolean };

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";

function CopyValue({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <span className="flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-2">
      <code className="min-w-0 flex-1 font-mono text-xs break-all">{value}</code>
      <button
        type="button"
        aria-label={`Copiar ${label}`}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          } catch {
            /* sem permissão: o valor continua selecionável */
          }
        }}
        className="shrink-0 rounded-md p-1 text-muted hover:bg-border/60 hover:text-foreground"
      >
        {copied ? <Check className="size-4 text-success" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      </button>
    </span>
  );
}

/**
 * Integração com o Fluig: gera o token que o Fluig do cliente usa para chamar a API do Fluig Hubble pelo
 * Cadastro de Serviços (Custom Authentication). O token aparece uma única vez. Só owner/admin.
 */
export function WidgetTokensPanel({ environments, tokens }: { environments: Env[]; tokens: WidgetTokenRow[] }) {
  const [state, action, pending] = useActionState<TokenActionState, FormData>(createWidgetToken, {});
  const [revoking, startRevoke] = useTransition();
  const [revokeMsg, setRevokeMsg] = useState<string | null>(null);
  const [envId, setEnvId] = useState(environments[0]?.id ?? "");
  const names = new Map(environments.map((e) => [e.id, e.name]));
  const selected = environments.find((e) => e.id === envId);
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const activeTokens = tokens.filter((t) => !t.revoked_at).length;

  return (
    // Recolhido por padrão: é configuração pontual; o resumo dos tokens fica visível no título.
    <CollapsiblePanel
      title="Widget do Fluig Hubble no Fluig"
      icon={PlugZap}
      aside={<span className="text-xs text-muted">{activeTokens === 1 ? "1 token ativo" : `${activeTokens} tokens ativos`}</span>}
    >
      <div>
        <p className="text-xs text-muted">
          O cliente vê, dentro do próprio Fluig, o Assistente IA, o analisador de logs e o Monitoramento deste ambiente. O Fluig chama o
          Fluig Hubble pelo Cadastro de Serviços com o token abaixo; o token fica no Fluig, nunca no navegador.
        </p>
      </div>

      {environments.length === 0 ? (
        <p className="text-sm text-muted">Cadastre um ambiente antes de gerar o token.</p>
      ) : (
        <form action={action} className="flex flex-wrap items-end gap-2">
          <label className="space-y-1 text-xs">
            <span className="font-medium">Ambiente</span>
            <select
              name="environmentId"
              value={envId}
              onChange={(e) => setEnvId(e.target.value)}
              className="block h-9 rounded-lg bg-surface-2 px-2 text-sm ring-1 ring-border/60 focus:ring-2 focus:ring-accent focus:outline-none"
            >
              {environments.map((e) => (
                <option key={e.id} value={e.id}>{e.name}</option>
              ))}
            </select>
          </label>
          <label className="min-w-48 flex-1 space-y-1 text-xs">
            <span className="font-medium">Nome do token</span>
            <input
              name="label"
              required
              maxLength={80}
              placeholder="ex.: Fluig produção"
              className="block h-9 w-full rounded-lg bg-surface-2 px-3 text-sm ring-1 ring-border/60 placeholder:text-muted focus:ring-2 focus:ring-accent focus:outline-none"
            />
          </label>
          <button
            type="submit"
            disabled={pending}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60"
          >
            {pending ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <KeyRound className="size-4" aria-hidden />}
            Gerar token
          </button>
          {selected && !selected.portal && (
            <p className="flex w-full items-center gap-1.5 text-xs text-warning">
              <TriangleAlert className="size-3.5" aria-hidden />
              Este ambiente não tem acesso ao portal: o Monitoramento do widget não vai funcionar (Assistente e logs funcionam).
            </p>
          )}
        </form>
      )}

      {state.message && !state.ok && <p role="alert" className="text-sm text-danger">{state.message}</p>}

      {state.ok && state.token && (
        <div className="space-y-3 rounded-lg border border-accent/40 bg-accent/5 p-4 text-sm">
          <p className="font-medium">Copie agora: o token não aparece de novo.</p>
          <ol className="list-decimal space-y-2 pl-5 text-xs">
            <li>
              No Fluig do cliente, com um administrador: <strong>Painel de controle › Desenvolvimento › Serviços › Adicionar</strong>, tipo
              <strong> REST</strong>, código <strong>hubble</strong>.
            </li>
            <li>
              <span className="block pb-1">Domínio:</span>
              <CopyValue value={origin} label="domínio" />
            </li>
            <li>
              <span className="block pb-1">
                Tipo de autenticação <strong>Custom</strong>; no campo Custom, cole (formato <code>Header:Valor</code>):
              </span>
              <CopyValue value={`Authorization:Bearer ${state.token}`} label="cabeçalho" />
            </li>
            <li>Importe o dataset <strong>dsHubble</strong> e o widget <strong>hubble_painel</strong> (pasta <code>fluig/</code> do projeto) e adicione o widget numa página.</li>
          </ol>
        </div>
      )}

      {revokeMsg && <p className="text-xs text-muted">{revokeMsg}</p>}

      {tokens.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-muted">
              <tr>
                <th className="py-1.5 pr-3 font-medium">Nome</th>
                <th className="py-1.5 pr-3 font-medium">Ambiente</th>
                <th className="py-1.5 pr-3 font-medium">Token</th>
                <th className="py-1.5 pr-3 font-medium">Criado</th>
                <th className="py-1.5 pr-3 font-medium">Último uso</th>
                <th className="py-1.5 font-medium" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {tokens.map((t) => (
                <tr key={t.id} className={cn(t.revoked_at && "text-muted")}>
                  <td className="py-2 pr-3 font-medium">{t.label}</td>
                  <td className="py-2 pr-3">{names.get(t.environment_id) ?? "—"}</td>
                  <td className="py-2 pr-3 font-mono">{t.token_prefix}…</td>
                  <td className="py-2 pr-3">{when(t.created_at)}</td>
                  <td className="py-2 pr-3">{when(t.last_used_at)}</td>
                  <td className="py-2 text-right">
                    {t.revoked_at ? (
                      <span>revogado</span>
                    ) : (
                      <button
                        type="button"
                        disabled={revoking}
                        onClick={() =>
                          startRevoke(async () => {
                            if (!window.confirm(`Revogar o token "${t.label}"? O widget desse Fluig para de funcionar.`)) return;
                            const res = await revokeWidgetToken(t.id);
                            setRevokeMsg(res.message ?? null);
                          })
                        }
                        className="rounded-md px-2 py-1 text-danger hover:bg-danger/10 disabled:opacity-50"
                      >
                        Revogar
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </CollapsiblePanel>
  );
}
