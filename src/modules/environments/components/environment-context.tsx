"use client";

import { createContext, useCallback, useContext, useMemo, useOptimistic, useSyncExternalStore, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { selectEnvironment } from "../selection-actions";
import { pushRecent, type EnvironmentOption } from "../selection-shared";

type Ctx = {
  options: EnvironmentOption[];
  /** Ambiente em uso: o da URL (?env=), senão o selecionado, senão o primeiro ativo. */
  current: EnvironmentOption | null;
  recent: string[];
  favorites: string[];
  toggleFavorite: (id: string) => void;
  select: (id: string) => void;
  pending: boolean;
};

const EnvironmentContext = createContext<Ctx | null>(null);

/* Favoritos: por navegador (localStorage), como o estado da sidebar. */
const FAV_KEY = "fis:env-favorites";
const FAV_EVENT = "fis:env-favorites";
function subscribe(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(FAV_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(FAV_EVENT, cb);
  };
}
const readFav = () => {
  try {
    return localStorage.getItem(FAV_KEY) ?? "";
  } catch {
    return "";
  }
};

export function EnvironmentProvider({
  options,
  selectedId,
  recent,
  children,
}: {
  options: EnvironmentOption[];
  selectedId: string | null;
  recent: string[];
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const [optimistic, setOptimistic] = useOptimistic({ selectedId, recent });

  const favRaw = useSyncExternalStore(subscribe, readFav, () => "");
  const favorites = useMemo(() => favRaw.split(",").filter((id) => options.some((o) => o.id === id)), [favRaw, options]);
  const toggleFavorite = useCallback(
    (id: string) => {
      const next = favorites.includes(id) ? favorites.filter((x) => x !== id) : [...favorites, id];
      try {
        localStorage.setItem(FAV_KEY, next.join(","));
      } catch {
        /* sem storage */
      }
      window.dispatchEvent(new Event(FAV_EVENT));
    },
    [favorites],
  );

  const urlEnv = params.get("env");
  const current = useMemo(() => {
    const byId = (id: string | null) => (id ? options.find((o) => o.id === id) ?? null : null);
    return byId(urlEnv) ?? byId(optimistic.selectedId) ?? options.find((o) => o.active) ?? options[0] ?? null;
  }, [options, urlEnv, optimistic.selectedId]);

  const select = useCallback(
    (id: string) => {
      start(async () => {
        setOptimistic({ selectedId: id, recent: pushRecent(optimistic.recent, id) });
        const res = await selectEnvironment(id);
        if (!res.ok) return;
        // Link com ?env= de outro ambiente: troca na URL para a tela acompanhar a escolha.
        if (params.has("env")) {
          const next = new URLSearchParams(params.toString());
          next.set("env", id);
          router.replace(`${pathname}?${next.toString()}`, { scroll: false });
        }
        router.refresh();
      });
    },
    [optimistic.recent, params, pathname, router, setOptimistic],
  );

  const value = useMemo(
    () => ({ options, current, recent: optimistic.recent, favorites, toggleFavorite, select, pending }),
    [options, current, optimistic.recent, favorites, toggleFavorite, select, pending],
  );
  return <EnvironmentContext.Provider value={value}>{children}</EnvironmentContext.Provider>;
}

/**
 * Id do ambiente global se ele estiver entre os que a tela aceita (`allowed`); senão "" (a tela
 * mostra o aviso). Fora da área logada, cai no primeiro aceito.
 */
export function useEnvironmentId(allowed: { id: string }[]): string {
  const ctx = useContext(EnvironmentContext);
  const id = ctx?.current?.id;
  if (id && allowed.some((a) => a.id === id)) return id;
  return ctx ? "" : (allowed[0]?.id ?? "");
}

/** Ambiente global (cabeçalho). Null fora da área logada. */
export function useEnvironment(): Ctx | null {
  return useContext(EnvironmentContext);
}
