import { CircleCheck, CircleDashed, CircleX, Network } from "lucide-react";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { Panel } from "@/components/ui/panel";
import { cn } from "@/lib/utils";
import type { ServiceMonitor } from "../analysis";

const STATUS = {
  ok: { label: "Operando", icon: CircleCheck, cls: "text-success" },
  falha: { label: "Em falha", icon: CircleX, cls: "text-danger" },
  "nao-monitorado": { label: "Não monitorado", icon: CircleDashed, cls: "text-muted" },
} as const;

/**
 * Serviços de apoio do Fluig (Solr, e-mail, licenças, tempo real...), vindos de
 * GET /environment/api/v2/monitors. "Não monitorado" significa que o Fluig não tem o serviço
 * configurado, e não é tratado como falha. Fica recolhido, a não ser que algum serviço esteja em falha.
 */
export function ServicesPanel({ services, error }: { services: ServiceMonitor[]; error: string | null }) {
  if (services.length === 0) {
    if (!error) return null;
    return (
      <Panel title="Serviços de apoio" icon={Network}>
        <p className="text-sm text-muted">{error}</p>
      </Panel>
    );
  }
  const failing = services.filter((s) => s.status === "falha").length;
  const operating = services.filter((s) => s.status === "ok").length;
  return (
    <CollapsiblePanel
      title="Serviços de apoio"
      icon={Network}
      defaultOpen={failing > 0}
      aside={
        <span className={cn("text-xs font-medium", failing > 0 ? "text-danger" : "text-success")}>
          {failing > 0 ? `${failing} em falha` : `${operating} operando`}
          <span className="ml-1 font-normal text-muted">de {services.length}</span>
        </span>
      }
    >
      <ul className="grid gap-2 @xl/main:grid-cols-2">
        {services.map((s) => {
          const st = STATUS[s.status];
          const Icon = st.icon;
          return (
            <li key={s.key} className="flex items-start gap-3 rounded-lg bg-surface-2 p-3">
              <Icon className={cn("mt-0.5 size-4 shrink-0", st.cls)} aria-hidden />
              <div className="min-w-0">
                <p className="text-sm font-medium">
                  {s.label}
                  <span className={cn("ml-2 text-xs font-normal", st.cls)}>{st.label}</span>
                </p>
                {s.status === "falha" && <p className="mt-0.5 text-xs text-muted">{s.effect}</p>}
                {s.status !== "nao-monitorado" && s.successRate !== null && (
                  <p className="mt-0.5 text-xs text-muted">Sucesso nas verificações: {s.successRate.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </CollapsiblePanel>
  );
}
