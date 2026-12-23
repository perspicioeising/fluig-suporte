/**
 * Versão do widget do Fluig para src/modules/environments/components/environment-context.tsx: o
 * ambiente é sempre o próprio Fluig onde o widget está (sem seletor). Mesmos nomes e contratos.
 */
import type { EnvironmentOption } from "@/modules/environments/selection-shared";

const host = () => (typeof location !== "undefined" ? location.host : "Fluig");

export const WIDGET_ENVIRONMENT_ID = "fluig-widget";

function current(): EnvironmentOption {
  return {
    id: WIDGET_ENVIRONMENT_ID,
    name: host(),
    host: host(),
    workspace: null,
    authType: "none",
    active: true,
    hasCredentials: false,
    // Sessão do próprio portal (o usuário já está logado no Fluig).
    portal: true,
    status: null,
  };
}

const noop = () => {};

export function useEnvironment() {
  return { options: [current()], current: current(), recent: [], favorites: [], toggleFavorite: noop, select: noop, pending: false };
}

export function useEnvironmentId(allowed: { id: string }[]): string {
  return allowed[0]?.id ?? WIDGET_ENVIRONMENT_ID;
}

export function EnvironmentProvider({ children }: { children: React.ReactNode }) {
  return children;
}
