/**
 * Substitui next/link dentro dos widgets do Fluig: link comum. Endereço interno do Fluig Hubble ("/catalogo/…")
 * vira o endereço completo do Fluig Hubble, aberto em outra aba (no Fluig essa rota não existe).
 */
import type { AnchorHTMLAttributes, ReactNode } from "react";

declare const HUBBLE_URL: string;

export default function Link({ href, children, ...rest }: Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & { href: string | { pathname?: string }; children?: ReactNode; prefetch?: boolean; scroll?: boolean; replace?: boolean }) {
  const raw = typeof href === "string" ? href : (href.pathname ?? "#");
  const internal = raw.startsWith("/");
  const { prefetch: _p, scroll: _s, replace: _r, ...anchor } = rest as Record<string, unknown>;
  void _p;
  void _s;
  void _r;
  return (
    <a {...(anchor as AnchorHTMLAttributes<HTMLAnchorElement>)} href={internal ? `${HUBBLE_URL}${raw}` : raw} target={internal ? "_blank" : (anchor.target as string | undefined)} rel="noreferrer">
      {children}
    </a>
  );
}
