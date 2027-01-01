/**
 * Monta um componente do Fluig Hubble dentro de um widget do Fluig, isolado num Shadow DOM: o CSS do
 * Fluig Hubble (Tailwind) não vaza para o portal e o CSS do portal (Bootstrap, Style Guide) não quebra o
 * Fluig Hubble. As regras @property do Tailwind só valem no documento, então vão para o <head> (registram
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
  // Raiz com o mesmo papel do <main> do Fluig Hubble: container queries (@container/main) e o tema.
  const app = document.createElement("div");
  app.className = "hubble-root @container/main bg-background text-foreground antialiased";
  // No escuro, o widget usa os cinzas do portal (regra no CSS gerado por build-fluig-widgets.mjs).
  app.setAttribute("data-portal", "fluig");
  shadow.appendChild(app);
  // Tema do Fluig Hubble acompanhando o do portal: o Fluig marca o modo escuro com <html class="theme-dark">
  // e o botão "Habilitar modo escuro" troca a classe sem recarregar (o observador acompanha).
  const applyTheme = () => {
    const dark = document.documentElement.classList.contains("theme-dark");
    app.setAttribute("data-theme", dark ? "dark" : "light");
    app.style.colorScheme = dark ? "dark" : "light";
  };
  applyTheme();
  new MutationObserver(applyTheme).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  // Painéis fixos do Fluig Hubble (ex.: assistente do log) abrem abaixo da barra fixa do portal: o widget
  // está dentro do conteúdo da página e não fica por cima dela.
  const applyTop = () => app.style.setProperty("--hubble-overlay-top", `${portalTopBarHeight(host)}px`);
  applyTop();
  window.addEventListener("resize", applyTop);
  const root = createRoot(app);
  root.render(node);
  return root;
}

/** Altura das barras fixas no topo da página (cabeçalho do Fluig), medida nos pontos do alto da tela. */
export function portalTopBarHeight(host: HTMLElement): number {
  let bottom = 0;
  const xs = [window.innerWidth / 2, window.innerWidth - 40, 40];
  for (const x of xs) {
    for (let el = document.elementFromPoint(x, 2); el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
      if (el === host || el.contains(host)) break;
      const pos = getComputedStyle(el).position;
      if (pos === "fixed" || pos === "sticky") {
        const r = el.getBoundingClientRect();
        if (r.top <= 1 && r.height < window.innerHeight / 2) bottom = Math.max(bottom, Math.ceil(r.bottom));
        break;
      }
    }
  }
  return bottom;
}
