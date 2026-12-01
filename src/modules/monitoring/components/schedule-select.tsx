"use client";

import { useEffect, useState, useTransition } from "react";
import { Check, LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { getMonitoringInterval, setMonitoringInterval, type IntervalState } from "../actions";
import { MONITORING_INTERVALS } from "../schedule";

const LABEL: Record<number, string> = { 15: "A cada 15 min", 30: "A cada 30 min", 60: "De hora em hora" };
const field = "rounded-lg bg-surface px-3 py-2 text-sm ring-1 ring-border transition focus:ring-2 focus:ring-accent focus:outline-none disabled:opacity-60";

/**
 * Intervalo da coleta agendada (servidor, mesmo com a tela fechada) do ambiente. Diferente da
 * "Atualização", que só vale enquanto a tela está aberta. Só owner/admin alteram.
 */
export function ScheduleSelect({ environmentId }: { environmentId: string }) {
  const [state, setState] = useState<{ envId: string; value: IntervalState | null }>({ envId: "", value: null });
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();

  useEffect(() => {
    let alive = true;
    void getMonitoringInterval(environmentId).then((v) => {
      if (alive) setState({ envId: environmentId, value: v });
    });
    return () => {
      alive = false;
    };
  }, [environmentId]);

  const current = state.envId === environmentId ? state.value : null;
  if (current && !current.available) {
    return (
      <div className="space-y-1">
        <span className="block text-xs font-medium text-muted">Coleta agendada</span>
        <p className="max-w-56 text-[11px] leading-tight text-muted" title={current.reason}>De hora em hora (padrão)</p>
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <label htmlFor="mon-schedule" className="flex items-center gap-1.5 text-xs font-medium text-muted">
        Coleta agendada
        {pending && <LoaderCircle className="size-3 animate-spin motion-reduce:animate-none" aria-hidden />}
        {saved && <Check className="size-3 text-success" aria-label="Salvo" />}
      </label>
      <select
        id="mon-schedule"
        value={current?.minutes ?? 60}
        disabled={!current || !current.canEdit || pending}
        title={
          current && !current.canEdit
            ? "Só owner ou admin do workspace alteram o intervalo."
            : "Coleta feita pelo servidor, mesmo com a tela fechada. Alimenta a Linha do tempo e os avisos."
        }
        onChange={(e) => {
          const minutes = Number(e.target.value);
          setError(null);
          setSaved(false);
          start(async () => {
            const res = await setMonitoringInterval(environmentId, minutes);
            if (res.ok) {
              setState({ envId: environmentId, value: { available: true, minutes: minutes as 15 | 30 | 60, canEdit: true } });
              setSaved(true);
              setTimeout(() => setSaved(false), 1600);
            } else setError(res.error ?? "Não foi possível salvar.");
          });
        }}
        className={cn(field)}
      >
        {MONITORING_INTERVALS.map((m) => (
          <option key={m} value={m}>{LABEL[m]}</option>
        ))}
      </select>
      {error && <p role="alert" className="max-w-56 text-[11px] text-danger">{error}</p>}
    </div>
  );
}
