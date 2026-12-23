import { authenticateWidget } from "@/modules/widget-api/auth";
import { widgetLogCitations } from "@/modules/widget-api/support";

export const maxDuration = 30;

/** Linhas de log citadas na documentação oficial, para a análise no widget do Fluig. Sem IA. */
export async function POST(request: Request) {
  const auth = await authenticateWidget(request, "widgetData");
  if (auth instanceof Response) return auth;
  return widgetLogCitations();
}
