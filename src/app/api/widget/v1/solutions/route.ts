import { SolutionsRequestSchema } from "@/modules/support/schemas";
import { authenticateWidget, readJsonBody } from "@/modules/widget-api/auth";
import { widgetSolutions } from "@/modules/widget-api/support";

export const maxDuration = 30;

/** Página oficial (TDN) de cada problema detectado no log, para o widget do Fluig. Sem IA. */
export async function POST(request: Request) {
  const auth = await authenticateWidget(request, "widgetData");
  if (auth instanceof Response) return auth;
  const body = await readJsonBody(request, 10_000);
  if (body instanceof Response) return body;
  return widgetSolutions(SolutionsRequestSchema.parse(body ?? {}));
}
