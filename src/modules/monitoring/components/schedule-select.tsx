"use client";

import { useEffect, useState, useTransition } from "react";
import { CalendarClock, Check, LoaderCircle } from "lucide-react";
import { getMonitoringInterval, setMonitoringInterval, type IntervalState } from "../actions";
import { MONITORING_INTERVALS } from "../schedule";
import { ghostField, ghostSelect } from "./field-styles";

const LABEL: Record<number, string> = { 15: "Coleta: 15 min", 30: "Coleta: 30 min", 60: "Coleta: 1 hora" };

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
      <span className={ghostField} title={`Coleta agendada pelo servidor. ${current.reason}`}>
        <CalendarClock className="size-3.5" aria-hidden />
        <span className="text-xs text-foreground/90">Coleta: 1 hora</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1">
      <label
        className={ghostField}
        title={
          current && !current.canEdit
            ? "Coleta agendada pelo servidor (mesmo com a tela fechada). Só owner ou admin alteram o intervalo."
            : "Coleta agendada pelo servidor, mesmo com a tela fechada. Alimenta a Linha do tempo e os avisos."
        }
      >
        {pending ? (
          <LoaderCircle className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />
        ) : saved ? (
          <Check className="size-3.5 text-success" aria-label="Salvo" />
        ) : (
          <CalendarClock className="size-3.5" aria-hidden />
        )}
        <span className="sr-only">Coleta agendada</span>
        <select
          value={current?.minutes ?? 60}
          disabled={!current || !current.canEdit || pending}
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
          className={ghostSelect}
        >
          {MONITORING_INTERVALS.map((m) => (
            <option key={m} value={m}>{LABEL[m]}</option>
          ))}
        </select>
      </label>
      {error && <span role="alert" className="max-w-48 text-[11px] leading-tight text-danger">{error}</span>}
    </span>
  );
}
