/**
 * Monta um componente do Hubble dentro de um widget do Fluig, isolado num Shadow DOM: o CSS do
 * Hubble (Tailwind) não vaza para o portal e o CSS do portal (Bootstrap, Style Guide) não quebra o
 * Hubble. As regras @property do Tailwind só valem no documento, então vão para o <head> (registram
 * só as variáveis --tw-*, sem efeito no resto da página).
 */
import { createRoot, type Root } from "react-dom/client";
import type { ReactNode } from "react";

declare const HUBBLE_CSS: string;
declare const HUBBLE_CSS_PROPERTIES: string;

const PROPS_STYLE_ID = "hubble-css-properties";

export function mountInShadow(host: HTMLElement, node: ReactNode): Root {
  if (!document.getElementById(PROPS_STYLE_ID) && HUBBLE_CSS_PROPERTIES) {
    const props = document.createElement("style");
    props.id = PROPS_STYLE_ID;
    props.textContent = HUBBLE_CSS_PROPERTIES;
    document.head.appendChild(props);
  }
  const shadow = host.shadowRoot ?? host.attachShadow({ mode: "open" });
  shadow.innerHTML = "";
  const style = document.createElement("style");
  style.textContent = HUBBLE_CSS;
  shadow.appendChild(style);
  // Raiz com o mesmo papel do <main> do Hubble: container queries (@container/main) e tema claro.
  const app = document.createElement("div");
  app.className = "hubble-root @container/main bg-background text-foreground antialiased";
  app.setAttribute("data-theme", "light");
  shadow.appendChild(app);
  const root = createRoot(app);
  root.render(node);
  return root;
}
