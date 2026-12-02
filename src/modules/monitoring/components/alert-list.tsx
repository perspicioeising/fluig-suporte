"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import type { Severity } from "@/modules/support/known-issues";
import { cn } from "@/lib/utils";
import type { MonitoringAlert } from "../analysis";

/**
 * Lista de alertas em linhas separadas por divisória (sem uma caixa por item). Os de prioridade
 * baixa ficam recolhidos quando há algo mais grave, para o que importa aparecer primeiro.
 */
export function AlertList({
  alerts,
  icon,
  text,
  label,
}: {
  alerts: MonitoringAlert[];
  icon: Record<Severity, React.ComponentType<{ className?: string }>>;
  text: Record<Severity, string>;
  label: Record<Severity, string>;
}) {
  const low = alerts.filter((a) => a.severity === "baixa");
  const collapsible = low.length > 0 && low.length < alerts.length;
  const [showLow, setShowLow] = useState(false);
  const visible = collapsible && !showLow ? alerts.filter((a) => a.severity !== "baixa") : alerts;

  return (
    <div>
      <ul className="divide-y divide-border">
        {visible.map((a) => {
          const Icon = icon[a.severity];
          return (
            <li key={a.id} className="flex gap-3 py-2.5 first:pt-0 animate-fade-in">
              <Icon className={cn("mt-0.5 size-4 shrink-0", text[a.severity])} aria-hidden />
              <div className="min-w-0">
                <p className="text-sm font-medium">
                  {a.title}
                  <span className={cn("ml-2 text-xs font-normal", text[a.severity])}>{label[a.severity]}</span>
                </p>
                <p className="mt-0.5 text-[13px] leading-snug text-muted">{a.detail}</p>
              </div>
            </li>
          );
        })}
      </ul>
      {collapsible && (
        <button
          type="button"
          onClick={() => setShowLow((v) => !v)}
          aria-expanded={showLow}
          className="mt-1 inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
        >
          <ChevronDown className={cn("size-3.5 transition-transform", showLow && "rotate-180")} aria-hidden />
          {showLow ? "Ocultar os de prioridade baixa" : `Mostrar ${low.length} de prioridade baixa`}
        </button>
      )}
    </div>
  );
}
