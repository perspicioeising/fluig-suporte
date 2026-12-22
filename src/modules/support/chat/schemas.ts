import * as z from "zod";
import type { Source } from "@/modules/assistant/types";

/**
 * Pedido do assistente do log. Entrada não confiável: tamanhos limitados e histórico saneado.
 * `context` é o resumo da análise + eventos relacionados, montado no navegador (nunca o log inteiro).
 */
export const LogChatRequestSchema = z.object({
  message: z.string().trim().min(2, { error: "Digite uma pergunta." }).max(2000, { error: "A pergunta pode ter no máximo 2000 caracteres." }),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(8000) }))
    .max(12)
    .catch([]),
  // Resumo (15k) + eventos (9k) + linhas da solicitação perguntada (até 2 × ~8k).
  context: z.string().min(1).max(44_000),
});
export type LogChatRequest = z.infer<typeof LogChatRequestSchema>;

/** Eventos enviados pelo servidor (NDJSON). */
export type LogChatEvent =
  | { type: "meta"; sources: Source[] }
  | { type: "delta"; text: string }
  | { type: "done"; sources: Source[] }
  | { type: "error"; message: string };
