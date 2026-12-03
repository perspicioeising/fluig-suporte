import { answerLogChat, WidgetLogChatSchema } from "@/modules/widget-api/ai";
import { authenticateWidget, readJsonBody, widgetJson } from "@/modules/widget-api/auth";

/** O agente do LYNN responde de uma vez e pode levar mais de 1 min. */
export const maxDuration = 120;

/**
 * Perguntas sobre o log analisado no widget do Fluig. O log é lido no navegador do usuário; aqui
 * chega só o resumo da análise e os eventos ligados à pergunta.
 */
export async function POST(request: Request) {
  const auth = await authenticateWidget(request, "widgetAiMinute");
  if (auth instanceof Response) return auth;
  const body = await readJsonBody(request, 120_000);
  if (body instanceof Response) return body;
  const parsed = WidgetLogChatSchema.safeParse(body);
  if (!parsed.success) return widgetJson({ error: "Pergunta ou contexto do log inválido." }, 400);
  return answerLogChat(auth, parsed.data, request.signal);
}
