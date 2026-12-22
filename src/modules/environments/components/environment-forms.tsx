"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import {
  clearCredentials,
  clearPortalCredentials,
  copyPortalCredentials,
  createEnvironment,
  deleteEnvironment,
  savePortalCredentials,
  saveCredentials,
  updateEnvironment,
} from "../actions";
import {
  AUTH_LABELS,
  AUTH_TYPES,
  DEFAULT_ENVIRONMENT_KIND,
  ENVIRONMENT_KIND_LABELS,
  ENVIRONMENT_KINDS,
  type AuthType,
  type EnvironmentKind,
  type EnvironmentSummary,
} from "../constants";
import { DEFAULT_INTERVAL, INTERVAL_LABEL, MONITORING_INTERVALS, normalizeInterval } from "@/modules/monitoring/schedule";
import { Checkbox, Field, FormMessage, inputClass, primaryButton, secondaryButton } from "./fields";

function AuthSelect({ id, defaultValue }: { id: string; defaultValue: AuthType }) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-sm font-medium">
        Autenticação
      </label>
      <select id={id} name="auth_type" defaultValue={defaultValue} className={inputClass}>
        {AUTH_TYPES.map((type) => (
          <option key={type} value={type}>
            {AUTH_LABELS[type]}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Cliente ou teste do time TOTVS. */
function KindChoice({ id, defaultValue }: { id: string; defaultValue: EnvironmentKind }) {
  return (
    <fieldset className="space-y-1">
      <legend className="text-sm font-medium">Tipo do ambiente</legend>
      <div className="grid grid-cols-2 gap-2">
        {ENVIRONMENT_KINDS.map((k) => (
          <label
            key={k}
            htmlFor={`${id}-${k}`}
            className="flex cursor-pointer items-start gap-2 rounded-lg p-2.5 text-sm ring-1 ring-border has-[:checked]:bg-accent/8 has-[:checked]:ring-accent"
          >
            <input type="radio" id={`${id}-${k}`} name="environment_kind" value={k} defaultChecked={defaultValue === k} className="mt-0.5" />
            <span>
              <span className="block font-medium">{ENVIRONMENT_KIND_LABELS[k]}</span>
              <span className="block text-xs text-muted">{k === "cliente" ? "Fluig de um cliente (produção ou homologação)." : "Ambiente de teste do time TOTVS."}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Intervalo da coleta agendada do Monitoramento (servidor, mesmo com a tela fechada). */
function IntervalSelect({ id, defaultValue }: { id: string; defaultValue: number }) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-sm font-medium">
        Coleta automática do Monitoramento
      </label>
      <select id={id} name="monitoring_interval_minutes" defaultValue={defaultValue} className={inputClass}>
        {MONITORING_INTERVALS.map((m) => (
          <option key={m} value={m}>
            A cada {INTERVAL_LABEL[m]}
            {m === DEFAULT_INTERVAL ? " (padrão)" : ""}
          </option>
        ))}
      </select>
      <p className="text-xs text-muted">Roda no servidor, mesmo com a tela fechada. Alimenta a Linha do tempo e os alertas.</p>
    </div>
  );
}

/** Cadastro de ambiente (usado no painel lateral "Novo ambiente"). */
export function CreateEnvironmentForm({ onDone, workspaces = [] }: { onDone?: () => void; workspaces?: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(createEnvironment, undefined);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok) {
      formRef.current?.reset();
      onDone?.();
    }
  }, [state, onDone]);

  return (
    <form ref={formRef} action={action} className="space-y-4">
      {/* Um workspace só: vai junto, para não depender do workspace ativo (que pode ser outro). */}
      {workspaces.length === 1 && <input type="hidden" name="workspace_id" value={workspaces[0].id} />}
      {workspaces.length > 1 && (
        <div className="space-y-1">
          <label htmlFor="workspace_id" className="text-sm font-medium">Workspace</label>
          <select id="workspace_id" name="workspace_id" defaultValue={workspaces[0].id} className={inputClass}>
            {workspaces.map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </select>
        </div>
      )}
      <Field
        id="name"
        label="Nome"
        placeholder="Ex.: CLIENTE X · PRODUÇÃO"
        errors={state?.errors?.name}
        hint="Gravado em maiúsculas, para a lista seguir um padrão."
        style={{ textTransform: "uppercase" }}
      />
      <KindChoice id="environment_kind" defaultValue={DEFAULT_ENVIRONMENT_KIND} />
      <Field
        id="base_url"
        label="URL base"
        placeholder="https://cliente.fluig.cloudtotvs.com.br"
        errors={state?.errors?.base_url}
        hint="Só o endereço do servidor (e o contexto, se houver)."
      />
      <AuthSelect id="auth_type" defaultValue="basic" />
      <IntervalSelect id="monitoring_interval_minutes" defaultValue={DEFAULT_INTERVAL} />
      <div className="space-y-2">
        <Checkbox id="is_active" name="is_active" label="Ambiente ativo" defaultChecked />
        <Checkbox
          id="allow_write_methods"
          name="allow_write_methods"
          label="Permitir métodos que alteram dados"
          hint="Desligado, o ambiente fica somente leitura (GET, HEAD, OPTIONS e consultas SOAP)."
          defaultChecked
        />
      </div>
      <FormMessage ok={state?.ok} message={state?.message} />
      <button type="submit" disabled={pending} className={primaryButton}>
        {pending ? "Salvando..." : "Criar ambiente"}
      </button>
      <p className="text-xs text-muted">Depois de criar, abra o ambiente na lista para cadastrar as credenciais.</p>
    </form>
  );
}

export function EnvironmentEditForm({ env }: { env: EnvironmentSummary }) {
  const [state, action, pending] = useActionState(updateEnvironment, undefined);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="id" value={env.id} />
      <Field id={`n-${env.id}`} name="name" label="Nome" defaultValue={env.name} errors={state?.errors?.name} hint="Gravado em maiúsculas." style={{ textTransform: "uppercase" }} />
      {env.environment_kind !== undefined && <KindChoice id={`k-${env.id}`} defaultValue={env.environment_kind} />}
      <Field id={`b-${env.id}`} name="base_url" label="URL base" defaultValue={env.base_url} errors={state?.errors?.base_url} />
      <AuthSelect id={`auth-${env.id}`} defaultValue={env.auth_type} />
      {env.monitoring_interval_minutes !== undefined && (
        <IntervalSelect id={`i-${env.id}`} defaultValue={normalizeInterval(env.monitoring_interval_minutes)} />
      )}
      <div className="space-y-2">
        <Checkbox id={`a-${env.id}`} name="is_active" label="Ambiente ativo" defaultChecked={env.is_active} />
        <Checkbox
          id={`w-${env.id}`}
          name="allow_write_methods"
          label="Permitir métodos que alteram dados"
          defaultChecked={env.allow_write_methods}
          hint="Alterar o tipo de autenticação remove as credenciais atuais."
        />
      </div>
      <FormMessage ok={state?.ok} message={state?.message} />
      <button type="submit" disabled={pending} className={primaryButton}>
        {pending ? "Salvando..." : "Salvar alterações"}
      </button>
    </form>
  );
}

export function CredentialsForm({ env }: { env: EnvironmentSummary }) {
  const [state, action, pending] = useActionState(saveCredentials, undefined);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok) formRef.current?.reset();
  }, [state]);

  if (env.auth_type === "none") {
    return <p className="text-sm text-muted">Este ambiente não usa autenticação.</p>;
  }

  const e = state?.errors;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        {env.has_credentials
          ? "Há credenciais cadastradas. Elas ficam cifradas e nunca são exibidas; preencha abaixo para substituir."
          : "Nenhuma credencial cadastrada."}
      </p>
      <form ref={formRef} action={action} className="space-y-4" autoComplete="off">
        <input type="hidden" name="id" value={env.id} />
        {env.auth_type === "basic" && (
          <>
            <Field id={`u-${env.id}`} name="username" label="Usuário" errors={e?.username} autoComplete="off" />
            <Field id={`p-${env.id}`} name="password" label="Senha" type="password" errors={e?.password} autoComplete="new-password" />
            <Field id={`tn-${env.id}`} name="tenant" label="Empresa (tenant), opcional" errors={e?.tenant} autoComplete="off" />
            <p className="-mt-1 text-xs text-muted">
              Só para Fluig com várias empresas (comum no 1.8): o número que aparece no endereço do portal, como o 2 em /portal/p/2/home. Deixe vazio se o login funciona sem ele.
            </p>
          </>
        )}
        {env.auth_type === "bearer" && <Field id={`t-${env.id}`} name="token" label="Token" type="password" errors={e?.token} autoComplete="off" />}
        {env.auth_type === "header" && (
          <>
            <Field id={`hn-${env.id}`} name="headerName" label="Nome do header" errors={e?.headerName} autoComplete="off" />
            <Field id={`hv-${env.id}`} name="headerValue" label="Valor" type="password" errors={e?.headerValue} autoComplete="off" />
          </>
        )}
        {env.auth_type === "oauth1" && (
          <>
            <Field id={`ck-${env.id}`} name="consumerKey" label="Consumer key" errors={e?.consumerKey} autoComplete="off" />
            <Field id={`cs-${env.id}`} name="consumerSecret" label="Consumer secret" type="password" errors={e?.consumerSecret} autoComplete="off" />
            <Field id={`tk-${env.id}`} name="token" label="Access token (opcional)" errors={e?.token} autoComplete="off" />
            <Field id={`ts-${env.id}`} name="tokenSecret" label="Token secret (opcional)" type="password" errors={e?.tokenSecret} autoComplete="off" />
          </>
        )}
        <FormMessage ok={state?.ok} message={state?.message} />
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? "Salvando..." : env.has_credentials ? "Substituir credenciais" : "Salvar credenciais"}
        </button>
      </form>
      {env.has_credentials && (
        <form action={clearCredentials}>
          <input type="hidden" name="id" value={env.id} />
          <button type="submit" className={secondaryButton}>
            Remover credenciais
          </button>
        </form>
      )}
    </div>
  );
}

/**
 * Acesso ao portal num ambiente que não é Basic (ex.: OAuth 1.0a para a API REST): usuário, senha e
 * empresa usados por Monitoramento, DevTools e SOAP. Evita um segundo cadastro para o mesmo servidor.
 * Se já existir um ambiente Basic no mesmo endereço, oferece copiar as credenciais dele.
 */
export function PortalAccessForm({ env, siblings }: { env: EnvironmentSummary; siblings: EnvironmentSummary[] }) {
  const [state, action, pending] = useActionState(savePortalCredentials, undefined);
  const [copyState, copyAction, copying] = useActionState(copyPortalCredentials, undefined);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) formRef.current?.reset();
  }, [state]);
  if (env.auth_type === "basic" || env.auth_type === "none") return null;
  const e = state?.errors;
  return (
    <section className="space-y-4 border-t border-border pt-5">
      <div>
        <h3 className="text-sm font-semibold">Acesso ao portal</h3>
        <p className="mt-1 text-xs text-muted">
          Monitoramento, DevTools e SOAP usam a sessão do portal (usuário e senha de administrador), que{" "}
          {AUTH_LABELS[env.auth_type]} não abre. Cadastre aqui e o mesmo ambiente serve para tudo.{" "}
          {env.has_portal_credentials ? <strong className="text-success">Acesso ao portal cadastrado.</strong> : "Ainda não cadastrado."}
        </p>
      </div>

      {siblings.length > 0 && !env.has_portal_credentials && (
        <form action={copyAction} className="space-y-2 rounded-lg bg-accent/8 p-3">
          <input type="hidden" name="id" value={env.id} />
          <p className="text-xs">
            Já existe um ambiente Basic no mesmo servidor. Copie o usuário e a senha dele (a cópia é feita no servidor):
          </p>
          <select name="sourceId" defaultValue={siblings[0].id} className={inputClass} aria-label="Ambiente de origem">
            {siblings.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <Checkbox id={`deact-${env.id}`} name="deactivate" label="Desativar o ambiente Basic depois de copiar" hint="Ele não é excluído: o histórico continua lá." />
          <FormMessage ok={copyState?.ok} message={copyState?.message} />
          <button type="submit" disabled={copying} className={secondaryButton}>
            {copying ? "Copiando..." : "Copiar acesso ao portal"}
          </button>
        </form>
      )}

      <form ref={formRef} action={action} className="space-y-4" autoComplete="off">
        <input type="hidden" name="id" value={env.id} />
        <Field id={`pu-${env.id}`} name="username" label="Usuário do portal" errors={e?.username} autoComplete="off" />
        <Field id={`pp-${env.id}`} name="password" label="Senha" type="password" errors={e?.password} autoComplete="new-password" />
        <Field
          id={`pt-${env.id}`}
          name="tenant"
          label="Empresa (tenant), opcional"
          errors={e?.tenant}
          autoComplete="off"
          hint="Só para Fluig com várias empresas (comum no 1.8): o número do endereço do portal, como o 2 em /portal/p/2/home."
        />
        <FormMessage ok={state?.ok} message={state?.message} />
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? "Salvando..." : env.has_portal_credentials ? "Substituir acesso ao portal" : "Salvar acesso ao portal"}
        </button>
      </form>
      {env.has_portal_credentials && (
        <form action={clearPortalCredentials}>
          <input type="hidden" name="id" value={env.id} />
          <button type="submit" className={secondaryButton}>Remover acesso ao portal</button>
        </form>
      )}
    </section>
  );
}

/** Exclusão em dois passos (o primeiro clique só pede confirmação). */
export function DeleteEnvironment({ env }: { env: EnvironmentSummary }) {
  const [confirm, setConfirm] = useState(false);
  if (!confirm) {
    return (
      <button type="button" onClick={() => setConfirm(true)} className="text-sm text-danger hover:underline">
        Excluir ambiente
      </button>
    );
  }
  return (
    <form action={deleteEnvironment} className="space-y-2 rounded-lg bg-danger/10 p-3">
      <input type="hidden" name="id" value={env.id} />
      <p className="text-sm">
        Excluir <strong>{env.name}</strong>? O histórico de execuções fica, mas as credenciais e as métricas do ambiente são apagadas.
      </p>
      <div className="flex gap-2">
        <button type="submit" className="rounded-md bg-danger px-3 py-1.5 text-sm font-medium text-white hover:opacity-90">
          Excluir
        </button>
        <button type="button" onClick={() => setConfirm(false)} className={secondaryButton}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
