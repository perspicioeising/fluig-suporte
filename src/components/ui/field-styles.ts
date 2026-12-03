/**
 * Controle discreto (sem fundo, só ícone + valor), usado nas barras do Monitoramento e do
 * Catálogo. O nome do controle fica no title (dica) e em texto só para leitor de tela.
 */
export const ghostField =
  "inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs text-muted transition-colors focus-within:ring-2 focus-within:ring-accent hover:bg-surface-2 hover:text-foreground";
/** field-sizing-content: o select fica do tamanho da opção escolhida, não da mais longa. */
export const ghostSelect =
  "cursor-pointer bg-transparent text-xs text-foreground/90 outline-none field-sizing-content disabled:cursor-default disabled:opacity-60";
/** Botão no mesmo estilo (ex.: "Atualizar", "Limpar"). */
export const ghostButton =
  "inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs text-muted transition-colors hover:bg-surface-2 hover:text-foreground disabled:pointer-events-none disabled:opacity-40";
