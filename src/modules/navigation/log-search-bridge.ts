/**
 * Ponte entre a paleta de comandos (Ctrl+K) e o Explorador de eventos da tela Análise.
 * Se a tela já está aberta, avisa por evento. Se não, deixa o termo no sessionStorage e navega;
 * a tela lê e consome o termo ao montar.
 */
export const PENDING_SEARCH_KEY = "fis:pending-log-search";
export const SEARCH_EVENT = "fis:log-search";

export function requestLogSearch(term: string, navigate: (href: string) => void) {
  if (window.location.pathname.startsWith("/analise")) {
    window.dispatchEvent(new CustomEvent(SEARCH_EVENT, { detail: term }));
    return;
  }
  try {
    sessionStorage.setItem(PENDING_SEARCH_KEY, term);
  } catch {
    /* sem storage: só navega */
  }
  navigate("/analise");
}
