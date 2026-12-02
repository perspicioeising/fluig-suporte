"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { clearCredentials, createEnvironment, deleteEnvironment, saveCredentials, updateEnvironment } from "../actions";
import { AUTH_LABELS, AUTH_TYPES, type AuthType, type EnvironmentSummary } from "../constants";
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

/** Cadastro de ambiente (usado no painel lateral "Novo ambiente"). */
export function CreateEnvironmentForm({ onDone }: { onDone?: () => void }) {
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
      <Field id="name" label="Nome" placeholder="Ex.: Cliente X · Produção" errors={state?.errors?.name} />
      <Field
        id="base_url"
        label="URL base"
        placeholder="https://cliente.fluig.cloudtotvs.com.br"
        errors={state?.errors?.base_url}
        hint="Só o endereço do servidor (e o contexto, se houver)."
      />
      <AuthSelect id="auth_type" defaultValue="basic" />
      <div className="space-y-2">
        <Checkbox id="is_active" name="is_active" label="Ambiente ativo" defaultChecked />
        <Checkbox
          id="allow_write_methods"
          name="allow_write_methods"
          label="Permitir métodos que alteram dados"
          hint="Desligado, o ambiente fica somente leitura (GET, HEAD, OPTIONS e consultas SOAP)."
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
      <Field id={`n-${env.id}`} name="name" label="Nome" defaultValue={env.name} errors={state?.errors?.name} />
      <Field id={`b-${env.id}`} name="base_url" label="URL base" defaultValue={env.base_url} errors={state?.errors?.base_url} />
      <AuthSelect id={`auth-${env.id}`} defaultValue={env.auth_type} />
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
