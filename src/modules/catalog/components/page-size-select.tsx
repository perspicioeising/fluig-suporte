"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { PAGE_SIZE, PAGE_SIZES, PAGE_SIZE_COOKIE } from "../types";

/**
 * Registros por página do catálogo. A escolha vai para a URL (?por=) e para um cookie de 1 ano,
 * que o servidor usa quando a URL não traz o valor: a preferência vale nas próximas visitas.
 */
export function PageSizeSelect({ value }: { value: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  function change(next: number) {
    document.cookie = `${PAGE_SIZE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    const url = new URL(window.location.href);
    if (next === PAGE_SIZE) url.searchParams.delete("por");
    else url.searchParams.set("por", String(next));
    url.searchParams.delete("page"); // outra quantidade por página: volta para a primeira
    start(() => router.replace(`${url.pathname}${url.search}`, { scroll: false }));
  }

  return (
    <label className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-surface-2 pl-2.5 pr-1 text-xs text-muted focus-within:ring-2 focus-within:ring-accent">
      <span>Por página</span>
      <select
        value={value}
        disabled={pending}
        onChange={(e) => change(Number(e.target.value))}
        className="cursor-pointer bg-transparent py-0.5 text-xs font-medium text-foreground outline-none disabled:opacity-60"
      >
        {PAGE_SIZES.map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
    </label>
  );
}
