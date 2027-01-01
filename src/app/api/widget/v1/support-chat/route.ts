import { LogChatRequestSchema } from "@/modules/support/chat/schemas";
import { authenticateWidget, readJsonBody, widgetJson } from "@/modules/widget-api/auth";
import { widgetSupportChat } from "@/modules/widget-api/support";

/** O agente do LYNN responde de uma vez e pode levar mais de 1 min. */
export const maxDuration = 120;

/**
 * Assistente do log da Análise de logs no widget do Fluig: o mesmo pedido da rota do Fluig Hubble
 * (/api/support/chat), com o resumo da análise e os eventos ligados à pergunta. O log em si fica no
 * navegador; segredos são ocultados aqui antes da IA.
 */
export async function POST(request: Request) {
  const auth = await authenticateWidget(request, "widgetAiMinute");
  if (auth instanceof Response) return auth;
  const body = await readJsonBody(request, 120_000);
  if (body instanceof Response) return body;
  const parsed = LogChatRequestSchema.safeParse(body);
  if (!parsed.success) return widgetJson({ error: parsed.error.issues[0]?.message ?? "Pergunta ou contexto do log inválido." }, 400);
  return widgetSupportChat(auth, parsed.data, request.signal);
}
