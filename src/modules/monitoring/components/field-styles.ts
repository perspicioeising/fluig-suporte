/** Select com o rótulo dentro da mesma caixa, para a barra do Monitoramento caber numa linha. */
export const inlineField =
  "inline-flex h-9 items-center gap-1.5 rounded-lg bg-surface-2 pl-3 pr-1.5 text-xs text-muted transition-colors focus-within:ring-2 focus-within:ring-accent hover:bg-border/60";
export const inlineSelect =
  "cursor-pointer bg-transparent py-1 text-sm font-medium text-foreground outline-none disabled:cursor-default disabled:opacity-60";
/** Versão menor (h-8), para barras secundárias como a da Linha do tempo. */
export const inlineFieldSm =
  "inline-flex h-8 items-center gap-1.5 rounded-lg bg-surface-2 pl-2.5 pr-1 text-xs text-muted transition-colors focus-within:ring-2 focus-within:ring-accent hover:bg-border/60";
export const inlineSelectSm = "cursor-pointer bg-transparent py-0.5 text-xs font-medium text-foreground outline-none";
/**
 * Controle discreto (sem fundo, só ícone + valor), para a barra do Monitoramento. O nome do
 * controle fica no title (dica) e em texto só para leitor de tela.
 */
export const ghostField =
  "inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs text-muted transition-colors focus-within:ring-2 focus-within:ring-accent hover:bg-surface-2 hover:text-foreground";
export const ghostSelect = "cursor-pointer bg-transparent text-xs text-foreground/90 outline-none disabled:cursor-default disabled:opacity-60";
