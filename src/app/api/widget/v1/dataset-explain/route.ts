import { answerDatasetExplain, WidgetDatasetSchema } from "@/modules/widget-api/ai";
import { authenticateWidget, readJsonBody, widgetJson } from "@/modules/widget-api/auth";

/** O agente do LYNN responde de uma vez e pode levar mais de 1 min. */
export const maxDuration = 120;

/** Raio-X de datasets para o widget do Fluig: explicação com IA a partir do código do dataset. */
export async function POST(request: Request) {
  const auth = await authenticateWidget(request, "widgetAiMinute");
  if (auth instanceof Response) return auth;
  const body = await readJsonBody(request, 200_000);
  if (body instanceof Response) return body;
  const parsed = WidgetDatasetSchema.safeParse(body);
  if (!parsed.success) return widgetJson({ error: "Pedido inválido: informe o dataset e o código (até 150 mil caracteres)." }, 400);
  return answerDatasetExplain(auth, parsed.data);
}
