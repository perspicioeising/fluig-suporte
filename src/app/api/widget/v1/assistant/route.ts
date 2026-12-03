import { answerAssistant, WidgetAssistantSchema } from "@/modules/widget-api/ai";
import { authenticateWidget, readJsonBody, widgetJson } from "@/modules/widget-api/auth";

/** O agente do LYNN responde de uma vez e pode levar mais de 1 min. */
export const maxDuration = 120;

/** Assistente IA para o widget do Fluig (documentação oficial, com fontes). */
export async function POST(request: Request) {
  const auth = await authenticateWidget(request, "widgetAiMinute");
  if (auth instanceof Response) return auth;
  const body = await readJsonBody(request, 60_000);
  if (body instanceof Response) return body;
  const parsed = WidgetAssistantSchema.safeParse(body);
  if (!parsed.success) return widgetJson({ error: "Pergunta inválida (de 2 a 4.000 caracteres)." }, 400);
  return answerAssistant(auth, parsed.data, request.signal);
}
